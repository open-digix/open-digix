/*
 * Copyright 2026 DigiX Lab
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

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
  createAttendanceAdjustment,
  createAttendanceShift,
  decideAttendanceRequest,
  getAttendanceEventDetail,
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
const eventId = "c1000000-0000-4000-8000-000000000002";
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
let approvalPending = true;
let reviewExceptions = true;
let inactiveAssignment = false;
let deniedReadResource: string | null = null;
let allowSelfEventPage = false;
let activeRole: "employee" | "manager" | "period_reader" | "shift_reader" | "no_access" = "employee";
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
          roles: [activeRole],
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
  if (req.method === "GET" &&
      (route === `/events/${eventId}` || route === `/events/me/${eventId}`)) {
    if (activeRole === "no_access" ||
        (route === `/events/${eventId}` && deniedReadResource === "/events")) {
      send(res, 403, { error: { code: "APP_PERMISSION_DENIED" } });
    } else {
      send(res, 200, {
        id: eventId, employee, kind: "in", source: "web", sourceKey: "event-key",
        eventAt: from, receivedAt: from,
        relatedShifts: [{ id: shiftId, shiftId, employee, startsAt: from, endsAt: to }],
      });
    }
    return;
  }
  if (req.method === "GET" && (route === "/events/page" || route === "/events/me/page")) {
    const self = route === "/events/me/page";
    if ((!self && deniedReadResource === "/events") ||
        (self && !allowSelfEventPage) || activeRole === "no_access") {
      send(res, 403, { error: { code: "APP_PERMISSION_DENIED" } });
    } else {
      send(res, 200, { items: [{
        id: "event-page-1", employee, kind: "in", source: "web", sourceKey: "page-key-1",
        eventAt: from, receivedAt: from,
      }], nextCursor: null });
    }
    return;
  }
  if (req.method === "GET" && route === "/requests/page") {
    if (deniedReadResource === "/requests" || activeRole === "no_access") {
      send(res, 403, { error: { code: "APP_PERMISSION_DENIED" } });
    } else {
      send(res, 200, { items: [{
        id: requestId, employee, type: "leave", status: "submitted",
        startsAt: from, endsAt: to, createdByMembershipId: memberId,
        approverMembershipId: "manager-a", lockVersion: 2,
      }], nextCursor: null });
    }
    return;
  }
  if (route === "/requests/inbox") {
    if (activeRole !== "manager") {
      send(res, 403, { error: { code: "APP_PERMISSION_DENIED" } });
    } else {
      send(res, 200, approvalPending ? [{
        id: requestId, employee, type: "leave", status: "submitted",
        startsAt: from, endsAt: to, createdByMembershipId: "requester-a",
        approverMembershipId: memberId, lockVersion: 2,
      }] : []);
    }
    return;
  }
  const lists: Record<string, unknown[]> = {
    "/shifts": [{ id: shiftId, name: "Ca synthetic", timeZone: "UTC", startsAt: from, endsAt: to }],
    "/assignments": [],
    "/events": [],
    "/requests": [],
    "/periods": [{ id: periodId, startsAt: from, endsAt: to, ruleVersion: "reviewed-v1", latestRevision: 0 }],
  };
  if (req.method === "GET" && route in lists) {
    if (activeRole === "no_access" ||
        (activeRole === "period_reader" && route !== "/periods") ||
        (activeRole === "shift_reader" && route !== "/shifts") ||
        route === deniedReadResource) {
      send(res, 403, { error: { code: "APP_PERMISSION_DENIED" } });
    } else {
      send(res, 200, lists[route]);
    }
  } else if (req.method === "GET" && route === `/periods/${periodId}/review`) {
    send(res, 200, { lines: [], exceptions: reviewExceptions ? [{ code: "MISSING_OUT", employee }] : [] });
  } else if (req.method === "POST" && route === "/shifts") {
    send(res, 201, { id: shiftId, ...data as object });
  } else if (req.method === "POST" && route === `/shifts/${shiftId}/assignments`) {
    if (inactiveAssignment) {
      send(res, 404, { error: { code: "EMPLOYEE_NOT_ACTIVE" } });
    } else {
      send(res, 201, { id: "assignment-a", employee: { tenantId, ...employee } });
    }
  } else if (req.method === "POST" && route === "/events") {
    send(res, 201, { id: "event-a", ...data as object, receivedAt: from });
  } else if (req.method === "POST" && route === "/requests") {
    send(res, 201, { id: requestId, ...data as object, lockVersion: 1 });
  } else if (req.method === "POST" && route === `/requests/${requestId}/adjustments`) {
    if (activeRole !== "manager") {
      send(res, 403, { error: { code: "APP_PERMISSION_DENIED" } });
    } else {
      send(res, 201, { id: eventId, ...data as object });
    }
  } else if (req.method === "POST" && route.startsWith(`/requests/${requestId}/actions/`)) {
    if (route.endsWith("/approve") && activeRole === "manager") approvalPending = false;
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
    approvalPending = true;
    reviewExceptions = true;
    inactiveAssignment = false;
    deniedReadResource = null;
    allowSelfEventPage = false;
    activeRole = "employee";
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

  it("explains when an employee is not active at the shift start", async () => {
    inactiveAssignment = true;
    expect(await assignAttendanceShift(appId, shiftId, employee)).toMatchObject({
      ok: false,
      status: 404,
      code: "EMPLOYEE_NOT_ACTIVE",
      message: "Nhân viên không hoạt động hoặc chưa có hiệu lực tại thời điểm bắt đầu ca. Vui lòng kiểm tra trạng thái, ngày hiệu lực hồ sơ và thời gian ca.",
    });
  });

  it("loads only the shifts resource for the shifts screen", async () => {
    const listed = await listAttendance(appId, from, to, "shifts");
    expect(listed).toMatchObject({
      ok: true,
      data: {
        shifts: [{ id: shiftId }],
        assignments: [], events: [], requests: [], periods: [],
        readable: { shifts: true },
      },
    });
    expect(received.map((item) => item.path)).toEqual([
      `/v1/apps/${appId}/attendance/shifts`,
    ]);

    received.length = 0;
    activeRole = "no_access";
    expect(await listAttendance(appId, from, to, "shifts"))
      .toMatchObject({ ok: true, data: { shifts: [], readable: { shifts: false } } });
    expect(received).toHaveLength(1);

    received.length = 0;
    activeRole = "shift_reader";
    render(<AttendanceWorkspace appId={appId} view="shifts" />);
    expect(await screen.findByText(/Ca synthetic/)).toBeTruthy();
    expect(received.map((item) => item.path)).toEqual([
      `/v1/apps/${appId}/attendance/shifts`,
    ]);
  });

  it("keeps readable periods when other attendance resources return 403", async () => {
    activeRole = "period_reader";
    expect(await listAttendance(appId, from, to)).toMatchObject({
      ok: true,
      data: {
        shifts: [], assignments: [], events: [], requests: [],
        periods: [{ id: periodId }],
        readable: {
          shifts: false, assignments: false, events: false,
          requests: false, periods: true,
        },
      },
    });
    render(<AttendanceWorkspace appId={appId} view="periods"
      initialMonth="2026-12" initialPeriodId={periodId} />);
    expect(await screen.findByRole("link", { name: "Liên kết tới kỳ công này" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Tạo kỳ công" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Đối soát" })).toBeNull();

    activeRole = "no_access";
    expect(await listAttendance(appId, from, to)).toMatchObject({
      ok: false, status: 403,
    });
  });

  it("distinguishes denied periods from a valid empty period list", async () => {
    activeRole = "shift_reader";
    expect(await listAttendance(appId, from, to)).toMatchObject({
      ok: true,
      data: {
        shifts: [{ id: shiftId }], periods: [],
        readable: { shifts: true, periods: false },
      },
    });
    render(<AttendanceWorkspace appId={appId} view="periods" />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Bạn không có quyền xem kỳ công trong ứng dụng này.",
    );
    expect(screen.queryByText(/0 kỳ công được phép xem/)).toBeNull();
    expect(screen.queryByRole("heading", { name: "Kỳ công và đối soát" })).toBeNull();
  });

  it.each([
    ["/shifts", "shifts", "Bạn không có quyền xem ca làm việc.", "Chưa có ca"],
    ["/assignments", "assignments", "Bạn không có quyền xem phân ca.", "0 phân ca"],
    ["/events", "events", "Bạn không có quyền xem sự kiện chấm công.", "0 sự kiện"],
    ["/requests", "requests", "Bạn không có quyền xem đơn chấm công.", "0 đơn"],
  ] as const)("renders an HTTP 403 for %s as denied, not empty", async (
    resource, view, warning, emptyText,
  ) => {
    deniedReadResource = resource;
    expect(await listAttendance(appId, from, to)).toMatchObject({
      ok: true, data: { readable: { [resource.slice(1)]: false } },
    });
    render(<AttendanceWorkspace appId={appId} view={view} />);
    if (view === "events" || view === "requests") {
      expect(await screen.findByText(
        "Bạn không có quyền xem hoặc thực hiện thao tác này.",
      )).toHaveAttribute("role", "status");
    } else {
      expect(await screen.findByRole("alert")).toHaveTextContent(warning);
    }
    expect(screen.queryByText(new RegExp(emptyText))).toBeNull();
    expect(received.some((entry) => entry.path.split("?")[0]
      .endsWith(`/attendance${resource}`))).toBe(true);
  });

  it("uses the self event page when team event read is denied", async () => {
    deniedReadResource = "/events";
    allowSelfEventPage = true;
    expect(await listAttendance(appId, from, to, "events")).toMatchObject({
      ok: true,
      data: {
        eventScope: "me",
        events: [{ id: "event-page-1" }],
        readable: { events: true },
      },
    });
    render(<AttendanceWorkspace appId={appId} view="events" />);
    expect(await screen.findByText(/Đang hiển thị 1 sự kiện của bạn/)).toBeTruthy();
    expect(received.some((entry) => entry.path.includes("/events/me/page?"))).toBe(true);
    expect(received.some((entry) => /\/attendance\/(shifts|assignments|requests|periods)(\?|$)/.test(entry.path))).toBe(false);
  });

  it("opens an event through its self route when team read is denied", async () => {
    deniedReadResource = "/events";
    expect(await getAttendanceEventDetail(appId, eventId, "me")).toMatchObject({
      ok: true,
      data: { relatedShifts: [{ id: shiftId }] },
    });
    expect(await getAttendanceEventDetail(appId, eventId, "all")).toMatchObject({
      ok: false,
      status: 403,
    });
    expect(received.some((entry) => entry.path.endsWith(`/events/me/${eventId}`))).toBe(true);
  });

  it("loads the request tab from the scoped request page", async () => {
    expect(await listAttendance(appId, from, to, "requests")).toMatchObject({
      ok: true,
      data: {
        requests: [{ id: requestId }],
        readable: { requests: true },
      },
    });
    expect(received.some((entry) => entry.path.includes("/requests/page?"))).toBe(true);
    expect(received.some((entry) => /\/attendance\/(shifts|assignments|events|periods)(\?|$)/.test(entry.path))).toBe(false);
  });

  it("sends correction evidence only through the approver action", async () => {
    const input = {
      expectedVersion: 3, assignmentId: shiftId, kind: "out" as const,
      eventAt: to, evidence: "Verified exit log", reason: "Missing checkout evidence",
    };
    expect(await createAttendanceAdjustment(appId, requestId, input)).toMatchObject({
      ok: false, status: 403,
    });
    activeRole = "manager";
    expect(await createAttendanceAdjustment(appId, requestId, input)).toMatchObject({
      ok: true, data: { id: eventId },
    });
    expect(received.find((entry) => entry.path.endsWith(`/requests/${requestId}/adjustments`) &&
      entry.body && (entry.body as { evidence?: string }).evidence === input.evidence),
    ).toMatchObject({ body: input, tenant: tenantId });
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

  it("lets the assigned manager decide from the inbox without attendance read access", async () => {
    activeRole = "manager";
    const user = userEvent.setup();
    render(<AttendanceWorkspace appId={appId} view="approvals" canApprove />);
    await user.click(await screen.findByRole("button", { name: "Phê duyệt" }));
    await user.click(await screen.findByRole("button", { name: "Xác nhận duyệt" }));
    await waitFor(() => {
      expect(approvalPending).toBe(false);
      expect(screen.getByText("Không có đơn đang chờ bạn duyệt.")).toBeTruthy();
    });
    expect(received.find((entry) => entry.path.endsWith(`/requests/${requestId}/actions/approve`)))
      .toMatchObject({ body: { expectedVersion: 2 } });
  });

  it("blocks HR confirmation on exceptions, then confirms after a clean review", async () => {
    const user = userEvent.setup();
    render(
      <AttendanceWorkspace appId={appId} view="periods" canReviewPeriod canConfirmPeriod
        initialMonth="2026-12"
        policy={{
          version: "reviewed-v1", timeZone: "Asia/Ho_Chi_Minh",
          period: "calendar_month", cutoffWorkingDays: 3, cutoffHour: 17,
          lateGraceMinutes: 5, selfApprovalAllowed: false, missingPunchIsException: true,
          correctionRequiresEvidence: false, approvalRequiredFor: [],
          officeShift: { startsAt: "09:00", endsAt: "17:00", breakStartsAt: "12:00", breakEndsAt: "13:00" },
        }}
      />,
    );
    await user.selectOptions(await screen.findByLabelText("Kỳ công"), periodId);
    await user.click(screen.getByRole("button", { name: "Đối soát" }));
    expect(await screen.findByRole("button", { name: "Kết quả đối soát (1 ngoại lệ)" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Xác nhận bảng công" })).toBeDisabled();
    reviewExceptions = false;
    await user.click(screen.getByRole("button", { name: "Đối soát" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Xác nhận bảng công" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Xác nhận bảng công" }));
    expect(await screen.findByText("Đã xác nhận bảng công. Chưa phải đã tính lương.")).toBeTruthy();
    expect(received.some((entry) => entry.method === "POST" &&
      entry.path.endsWith(`/periods/${periodId}/actions/confirm`))).toBe(true);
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
