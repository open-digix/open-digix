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

const { token, push } = vi.hoisted(() => ({ token: vi.fn(), push: vi.fn() }));
vi.mock("next-auth/jwt", () => ({ getToken: token }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: () => undefined }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

import PayrollWorkspace from "@/components/payroll/PayrollWorkspace";

const tenantId = "a1000000-0000-4000-8000-000000000010";
const appId = "a1000000-0000-4000-8000-000000000011";
const periodId = "a1000000-0000-4000-8000-000000000012";
const runId = "a1000000-0000-4000-8000-000000000013";
const ruleSetId = "a1000000-0000-4000-8000-000000000014";
const batchId = "a1000000-0000-4000-8000-000000000015";
const members = {
  maker: "a1000000-0000-4000-8000-000000000016",
  approver: "a1000000-0000-4000-8000-000000000017",
  employee: "a1000000-0000-4000-8000-000000000018",
};
type Role = keyof typeof members;
let role: Role = "maker";
let status: "draft" | "submitted" | "approved" = "draft";
let version = 1;
let server: ReturnType<typeof createServer>;
let previousGatewayUrl: string | undefined;
const writes: Array<{ role: Role; path: string; body: unknown; key?: string }> = [];
let syncCalls = 0;

function send(res: ServerResponse, statusCode: number, data: unknown) {
  res.writeHead(statusCode, { "content-type": "application/json" });
  res.end(JSON.stringify(data));
}

const permissions: Record<Role, string[]> = {
  maker: ["periods.read", "inputs.import", "runs.compute", "runs.read", "runs.submit"],
  approver: ["runs.read", "runs.approve"],
  employee: ["payslips.read"],
};
const period = {
  id: periodId, code: "2026-12", name: "Tháng 12", startDate: "2026-12-01",
  endDate: "2026-12-31", status: "open", closedRunId: null, version: 1,
  createdAt: "2026-12-01T00:00:00Z",
};
function run() {
  return {
    id: runId, periodId, runNo: 1, ruleSetId, inputBatchId: batchId, inputHash: "abc",
    status, lineCount: 1, blockedCount: 0, totalGross: "10000000",
    totalDeductions: "0", totalNet: "10000000",
    createdByMembershipId: members.maker,
    submittedByMembershipId: status === "draft" ? null : members.maker,
    submittedAt: status === "draft" ? null : "2026-12-08T00:00:00Z",
    decidedByMembershipId: status === "approved" ? members.approver : null,
    decidedAt: status === "approved" ? "2026-12-08T01:00:00Z" : null,
    decisionReason: null, version, createdAt: "2026-12-08T00:00:00Z",
    lines: [],
  };
}

async function handle(req: IncomingMessage, res: ServerResponse) {
  const path = new URL(req.url ?? "/", "http://localhost").pathname;
  if (path === "/v1/me") {
    send(res, 200, {
      user: { id: members[role], status: "active" },
      memberships: [{
        id: members[role], status: "active", roles: [role],
        tenant: { id: tenantId, status: "active", name: "Synthetic", slug: "synthetic" },
      }],
    });
    return;
  }
  if (req.headers.authorization !== `Bearer ${role}-token` ||
      req.headers["x-tenant-id"] !== tenantId) {
    send(res, 403, { error: { code: "TENANT_ACCESS_DENIED" } });
    return;
  }
  const route = path.replace(`/v1/apps/${appId}/payroll`, "");
  if (route === "/access") {
    send(res, 200, {
      membershipId: members[role],
      permissions: permissions[role].map((item) => `hr.payroll.${item}`),
    });
  } else if (route === "/periods" && permissions[role].includes("periods.read")) {
    send(res, 200, { items: [period] });
  } else if (route === `/periods/${periodId}` && permissions[role].includes("periods.read")) {
    send(res, 200, { ...period, inputBatches: [], runs: [run()] });
  } else if (route === `/runs/${runId}` && role !== "employee") {
    send(res, 200, run());
  } else if (route === `/periods/${periodId}/inputs/sync`) {
    syncCalls++;
    send(res, 409, { error: { code: "PAYROLL_SOURCE_BLOCKED",
      reason: "not_closed", message: "Attendance period is not confirmed." } });
  } else if (route === "/rule-sets" || route === "/members") {
    send(res, 200, { items: [] });
  } else if (route === "/payslips/me" && role === "employee") {
    send(res, 200, { items: status === "approved" ? [{
      employeeRecordId: "employee-a", employeeCode: "NV01", fullName: "Người A",
      membershipId: members.employee, status: "ok", errorCode: null,
      periodId, periodCode: "2026-12", periodName: "Tháng 12",
      startDate: "2026-12-01", endDate: "2026-12-31",
      runId, runNo: 1, gross: "10000000", deductions: "0", net: "10000000",
      approvedAt: "2026-12-08T01:00:00Z", components: [],
    }] : [] });
  } else if (route.endsWith("/actions/submit") || route.endsWith("/actions/approve")) {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(Buffer.from(chunk as Uint8Array));
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as { expectedVersion: number };
    writes.push({
      role, path: route, body, key: req.headers["idempotency-key"] as string | undefined,
    });
    if (body.expectedVersion !== version ||
        (route.endsWith("/submit") && role !== "maker") ||
        (route.endsWith("/approve") && role !== "approver")) {
      send(res, 409, { error: { code: "VERSION_CONFLICT" } });
      return;
    }
    status = route.endsWith("/submit") ? "submitted" : "approved";
    version++;
    send(res, 200, run());
  } else {
    send(res, 403, { error: { code: "APP_PERMISSION_DENIED" } });
  }
}

describe("Payroll role journey through UI → actions → authenticated HTTP", () => {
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
    role = "maker";
    status = "draft";
    version = 1;
    writes.length = 0;
    syncCalls = 0;
    token.mockImplementation(async () => ({ accessToken: `${role}-token` }));
  });

  it("separates maker → approver → own payslip with versioned audited actions", async () => {
    const user = userEvent.setup();
    const maker = render(<PayrollWorkspace appId={appId} appName="Nhân sự" hasPayrollFeature
      initialTab="run_detail" initialPeriodId={periodId} initialRunId={runId} />);
    await user.click(await screen.findByTestId("btn-submit-run"));
    await waitFor(() => expect(status).toBe("submitted"));
    expect(writes[0]).toMatchObject({
      role: "maker", path: `/runs/${runId}/actions/submit`,
      body: { expectedVersion: 1 },
    });
    expect(writes[0].key).toBeTruthy();
    maker.unmount();

    role = "approver";
    const approver = render(<PayrollWorkspace appId={appId} appName="Nhân sự" hasPayrollFeature
      initialTab="run_detail" initialPeriodId={periodId} initialRunId={runId} />);
    expect(screen.queryByRole("tab", { name: "Kỳ lương" })).toBeNull();
    await user.click(await screen.findByTestId("btn-approve-run"));
    await waitFor(() => expect(status).toBe("approved"));
    expect(writes[1]).toMatchObject({
      role: "approver", path: `/runs/${runId}/actions/approve`,
      body: { expectedVersion: 2 },
    });
    approver.unmount();

    role = "employee";
    render(<PayrollWorkspace appId={appId} appName="Nhân sự" hasPayrollFeature
      initialTab="my_payslips" />);
    expect(await screen.findByText(/Phiếu lương đã duyệt của tôi/)).toBeTruthy();
    expect(screen.queryByRole("tab", { name: "Kỳ lương" })).toBeNull();
    expect(screen.queryByTestId("btn-submit-run")).toBeNull();
    expect(writes).toHaveLength(2);
  });

  it("does not import attendance data on entry; an explicit sync reports missing source", async () => {
    const user = userEvent.setup();
    render(<PayrollWorkspace appId={appId} appName="Nhân sự" hasPayrollFeature
      initialTab="periods" initialPeriodId={periodId} />);
    const sync = await screen.findByTestId("btn-sync-sources");
    expect(syncCalls).toBe(0);
    await user.click(sync);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Kỳ công chưa được xác nhận cho kỳ lương này.",
    );
    expect(syncCalls).toBe(1);
    expect(screen.getByText(/Chưa có lô đầu vào nào/)).toBeTruthy();
    expect(screen.getByTestId("btn-open-manual-input")).toBeEnabled();
  });
});
