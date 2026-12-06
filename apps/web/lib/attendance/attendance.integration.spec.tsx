import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const { token } = vi.hoisted(() => ({ token: vi.fn() }));
vi.mock("next-auth/jwt", () => ({ getToken: token }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: () => undefined }),
}));

import AttendanceWorkspace from "@/components/attendance/AttendanceWorkspace";
import {
  assignAttendanceShift,
  confirmAttendancePeriod,
  createAttendancePeriod,
  createAttendanceRequest,
  createAttendanceShift,
  decideAttendanceRequest,
  listAttendance,
  recordAttendance,
  reviewAttendancePeriod,
} from "./actions";

const tenantId = "11111111-1111-4111-8111-111111111110";
const appId = "a1000000-0000-4000-8000-000000000001";
const sourceAppId = "a1000000-0000-4000-8000-000000000002";
const employeeId = "e1000000-0000-4000-8000-000000000001";
const shiftId = "b1000000-0000-4000-8000-000000000001";
const requestId = "c1000000-0000-4000-8000-000000000001";
const periodId = "d1000000-0000-4000-8000-000000000001";
const memberId = "a1000000-0000-4000-8000-000000000003";
const from = "2026-12-06T09:00:00.000Z";
const to = "2026-12-06T17:00:00.000Z";
const employee = { sourceAppId, employeeId };

type Received = {
  method: string;
  path: string;
  authorization?: string;
  tenant?: string;
  key?: string;
  body?: unknown;
};

const received: Received[] = [];
let shareActive = true;
let server: ReturnType<typeof createServer>;
let previousGatewayUrl: string | undefined;

function send(res: ServerResponse, status: number, value: unknown) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(value));
}

async function handle(req: IncomingMessage, res: ServerResponse) {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.from(chunk as Uint8Array));
  const raw = Buffer.concat(chunks).toString("utf8");
  const path = new URL(req.url ?? "/", "http://localhost").pathname;
  const data = raw ? (JSON.parse(raw) as unknown) : undefined;
  if (path === "/v1/me") {
    send(res, 200, {
      user: { id: memberId, status: "active" },
      memberships: [
        {
          id: memberId,
          status: "active",
          roles: ["employee"],
          tenant: { id: tenantId, status: "active", name: "Synthetic", slug: "synthetic" },
        },
      ],
    });
    return;
  }
  received.push({
    method: req.method ?? "GET",
    path: req.url ?? "",
    authorization: req.headers.authorization,
    tenant: req.headers["x-tenant-id"] as string | undefined,
    key: req.headers["idempotency-key"] as string | undefined,
    body: data,
  });
  if (req.headers.authorization !== "Bearer synthetic-web-token" ||
      req.headers["x-tenant-id"] !== tenantId) {
    send(res, 403, { error: { code: "TENANT_ACCESS_DENIED" } });
    return;
  }
  if (!shareActive && path !== `/v1/apps/${appId}/attendance/shifts`) {
    send(res, 503, { error: { code: "EMPLOYEE_SOURCE_UNAVAILABLE" } });
    return;
  }
  const route = path.replace(`/v1/apps/${appId}/attendance`, "");
  const lists: Record<string, unknown[]> = {
    "/shifts": [{ id: shiftId, name: "Ca synthetic", timeZone: "UTC", startsAt: from, endsAt: to }],
    "/assignments": [],
    "/events": [],
    "/requests": [],
    "/periods": [{ id: periodId, startsAt: from, endsAt: to, ruleVersion: "reviewed-v1", latestRevision: 0 }],
  };
  if (req.method === "GET" && route in lists) {
    send(res, 200, lists[route]);
  } else if (req.method === "GET" && route === `/periods/${periodId}/review`) {
    send(res, 200, { lines: [], exceptions: [{ code: "MISSING_OUT", employee }] });
  } else if (req.method === "POST" && route === "/shifts") {
    send(res, 201, { id: shiftId, ...data as object });
  } else if (req.method === "POST" && route === `/shifts/${shiftId}/assignments`) {
    send(res, 201, { id: "assignment-a", employee: { tenantId, ...employee } });
  } else if (req.method === "POST" && route === "/events") {
    send(res, 201, { id: "event-a", ...data as object, receivedAt: from });
  } else if (req.method === "POST" && route === "/requests") {
    send(res, 201, { id: requestId, ...data as object, lockVersion: 1 });
  } else if (req.method === "POST" && route.startsWith(`/requests/${requestId}/actions/`)) {
    send(res, 200, { id: requestId, status: route.split("/").at(-1), lockVersion: 2 });
  } else if (req.method === "POST" && route === "/periods") {
    send(res, 201, { id: periodId, ...data as object });
  } else if (req.method === "POST" && route === `/periods/${periodId}/actions/confirm`) {
    send(res, 200, { revision: 1, checksum: "synthetic-checksum" });
  } else {
    send(res, 404, { error: { code: "NOT_FOUND" } });
  }
}

describe("Attendance Web → synthetic HTTP API (no production runtime)", () => {
  beforeAll(async () => {
    previousGatewayUrl = process.env.API_INTERNAL_URL;
    server = createServer((req, res) => {
      void handle(req, res).catch(() => send(res, 500, { error: { code: "FIXTURE_ERROR" } }));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    process.env.API_INTERNAL_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    if (previousGatewayUrl === undefined) delete process.env.API_INTERNAL_URL;
    else process.env.API_INTERNAL_URL = previousGatewayUrl;
    await new Promise<void>((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve()),
    );
  });

  beforeEach(() => {
    received.length = 0;
    shareActive = true;
    token.mockResolvedValue({ accessToken: "synthetic-web-token" });
  });

  it("sends tenant, auth, source refs and idempotency through real server actions", async () => {
    const listed = await listAttendance(appId, from, to);
    expect(listed).toMatchObject({
      ok: true,
      data: { shifts: [{ id: shiftId }], periods: [{ id: periodId }] },
    });
    expect(received).toHaveLength(5);
    expect(received.every((item) =>
      item.tenant === tenantId && item.authorization === "Bearer synthetic-web-token",
    )).toBe(true);
    expect(received.find((item) => item.path.includes("/assignments?"))?.path)
      .toContain("from=2026-12-06T09%3A00%3A00.000Z");

    await createAttendanceShift(appId, {
      name: "Day", timeZone: "UTC", startsAt: from, endsAt: to,
    });
    await assignAttendanceShift(appId, shiftId, employee);
    const clock = await recordAttendance(appId, {
      employee, kind: "in", eventAt: from, idempotencyKey: "retry-key-1",
    });
    expect(clock).toMatchObject({ ok: true, data: { id: "event-a" } });
    expect(received.find((item) => item.path.endsWith("/events"))).toMatchObject({
      key: "retry-key-1",
      body: { employee, kind: "in", eventAt: from },
    });
    await createAttendanceRequest(appId, {
      employee, type: "leave", startsAt: from, endsAt: to, reason: "Synthetic",
    });
    await decideAttendanceRequest(appId, requestId, "approve", 2);
    await createAttendancePeriod(appId, {
      startsAt: from, endsAt: to, timeZone: "UTC", ruleVersion: "reviewed-v1",
    });
    expect(await reviewAttendancePeriod(appId, periodId))
      .toMatchObject({ ok: true, data: { exceptions: [{ code: "MISSING_OUT" }] } });
    expect(await confirmAttendancePeriod(appId, periodId))
      .toMatchObject({ ok: true, data: { revision: 1 } });
    expect(received.find((item) => item.path.endsWith("/actions/approve"))?.body)
      .toEqual({ expectedVersion: 2 });
  });

  it("enables self punch only with the server-provided Employee ref", async () => {
    const user = userEvent.setup();
    render(
      <AttendanceWorkspace
        appId={appId}
        myEmployee={employee}
      />,
    );
    const punch = await screen.findByRole("button", { name: "Chấm vào" });
    await user.click(punch);
    await waitFor(() => {
      expect(
        received.find((item) => item.method === "POST" && item.path.endsWith("/events")),
      ).toMatchObject({
        body: { employee, kind: "in" },
      });
    });
  });

  it("fails closed on revoke and clears personnel data displayed by the Web component", async () => {
    const user = userEvent.setup();
    render(<AttendanceWorkspace appId={appId} />);
    expect(await screen.findByText(/Ca synthetic/)).toBeTruthy();
    shareActive = false;
    await user.click(screen.getByRole("button", { name: "Tải lại" }));
    await waitFor(() => {
      expect(screen.queryByText(/Ca synthetic/)).toBeNull();
      expect(screen.getByRole("status").textContent).toContain("chưa sẵn sàng");
    });
    expect(await recordAttendance(appId, {
      employee, kind: "in", eventAt: from, idempotencyKey: "retry-key-2",
    })).toMatchObject({
      ok: false, status: 503, code: "EMPLOYEE_SOURCE_UNAVAILABLE",
    });
  });

  it("does not call the API without login or with an invalid app ID", async () => {
    token.mockResolvedValue(null);
    expect(await listAttendance(appId, from, to)).toMatchObject({
      ok: false, status: 401, code: "AUTHENTICATION_REQUIRED",
    });
    expect(received).toEqual([]);
    token.mockResolvedValue({ accessToken: "synthetic-web-token" });
    expect(await listAttendance("not-a-uuid", from, to)).toMatchObject({
      ok: false, status: 422, code: "INVALID_ATTENDANCE_ID",
    });
    expect(received).toEqual([]);
  });
});
