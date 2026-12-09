#!/usr/bin/env node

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

/*
 * OIDC-backed fixture flow for the isolated Attendance integration project.
 * Test credentials are read from the protected demo-users secret file and
 * never printed. Requests go through APISIX, not directly to the API service.
 */
import { readFile } from "node:fs/promises";

const gateway = process.env.ATTENDANCE_GATEWAY_URL ?? "http://localhost:3201";
const realm = process.env.ATTENDANCE_OIDC_ISSUER ?? "http://localhost:8280/realms/digix";
const secretFile = process.env.ATTENDANCE_INTEGRATION_SECRET_FILE ??
  "/tmp/opencode/digix-attendance-integration-secrets/demo-users.json";
const employeeAppId = "a1000000-0000-4000-8000-000000000001";
const attendanceAppId = "a1000000-0000-4000-8000-000000000002";
const employeeId = "e1000000-0000-4000-8000-000000000001";
const employeeRef = { sourceAppId: employeeAppId, employeeId };

const secretStore = JSON.parse(await readFile(secretFile, "utf8"));
const users = secretStore.users;

async function token(username) {
  const password = users?.[username];
  if (typeof password !== "string" || password.length < 16) {
    throw new Error(`No generated test credential for ${username}.`);
  }
  const body = new URLSearchParams({
    grant_type: "password",
    client_id: "attendance-gateway-test",
    username,
    password,
  });
  const response = await fetch(`${realm}/protocol/openid-connect/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!response.ok) throw new Error(`OIDC token request failed (${response.status}).`);
  const result = await response.json();
  if (typeof result.access_token !== "string") {
    throw new Error("OIDC token response omitted access_token.");
  }
  return result.access_token;
}

async function api(path, accessToken, tenantId, { method = "GET", body, headers = {}, expected } = {}) {
  const response = await fetch(new URL(path, gateway), {
    method,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(tenantId ? { "X-Tenant-Id": tenantId } : {}),
      ...(body ? { "content-type": "application/json" } : {}),
      ...headers,
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await response.text();
  let result;
  try {
    result = text ? JSON.parse(text) : null;
  } catch {
    result = null;
  }
  if (expected && response.status !== expected) {
    throw new Error(`${method} ${path} expected ${expected}, got ${response.status}: ${text}`);
  }
  if (!expected && !response.ok) {
    throw new Error(`${method} ${path} failed with HTTP ${response.status}.`);
  }
  return { status: response.status, data: result };
}

const args = new Set(process.argv.slice(2));
const revokeGrant = args.has("--revoke");
const verifyRevoked = args.has("--verify-revoked");
const leavePending = args.has("--leave-pending");
const grantIdsToRevoke = (process.env.ATTENDANCE_GRANT_ID ?? "")
  .split(",")
  .map((id) => id.trim())
  .filter(Boolean);
const adminToken = await token("attendance.admin");
const employeeToken = await token("attendance.employee");
const approverToken = await token("attendance.approver");

const identity = await api("/v1/me", employeeToken, "");
const employeeMembership = identity.data?.memberships?.find(
  (item) => item.tenant?.slug === "attendance_integration" && item.status === "active",
);
const tenantId = employeeMembership?.tenant?.id;
if (!tenantId || !employeeMembership.id) {
  throw new Error("Employee OIDC identity is not active in the seeded tenant.");
}
const approverIdentity = await api("/v1/me", approverToken, tenantId);
const approverMembership = approverIdentity.data?.memberships?.find(
  (item) => item.tenant?.id === tenantId && item.status === "active",
);
if (!approverMembership?.id || approverMembership.id === employeeMembership.id) {
  throw new Error("Approver must be a distinct active OIDC membership.");
}
const adminIdentity = await api("/v1/me", adminToken, tenantId);
const adminMembership = adminIdentity.data?.memberships?.find(
  (item) => item.tenant?.id === tenantId && item.status === "active",
);
if (!adminMembership?.id) throw new Error("Integration admin OIDC identity is unavailable.");

const base = `/v1/apps/${attendanceAppId}/attendance`;
const range = new URLSearchParams({
  from: new Date(Date.now() - 60 * 60_000).toISOString(),
  to: new Date(Date.now() + 60 * 60_000).toISOString(),
});

if (revokeGrant) {
  if (grantIdsToRevoke.length === 0) throw new Error("Set ATTENDANCE_GRANT_ID for revoke mode.");
  if (!verifyRevoked) {
    for (const grantId of grantIdsToRevoke) {
      await api(
        `/v1/apps/${employeeAppId}/employee-read-grants/${grantId}`,
        adminToken,
        tenantId,
        { method: "DELETE", body: { expectedRevision: 1 }, expected: 200 },
      );
    }
  }
  const after = await api(`${base}/events?${range}`, employeeToken, tenantId);
  if (after.data.some((event) => event.employee?.employeeId === employeeId)) {
    throw new Error("Revoked grant still exposes an Attendance event.");
  }
  const denied = await api(`${base}/events`, employeeToken, tenantId, {
    method: "POST",
    body: { employee: employeeRef, kind: "out", eventAt: new Date().toISOString() },
    headers: { "idempotency-key": crypto.randomUUID() },
    expected: 404,
  });
  console.log(JSON.stringify({
    result: "revocation-verified",
    tenantId,
    grantIds: grantIdsToRevoke,
    readAfterRevoke: after.data.length,
    writeAfterRevoke: denied.status,
  }));
  process.exit(0);
}

const grantResult = await api(
  `/v1/apps/${employeeAppId}/employee-read-grants`,
  adminToken,
  tenantId,
  {
    method: "POST",
    body: {
      targetAppId: attendanceAppId,
      employeeIds: [employeeId],
      targetRoles: ["employee", "approver", "attendance_manager"],
      expiresAt: new Date(Date.now() + 60 * 60_000).toISOString(),
    },
    expected: 201,
  },
);
const grantId = grantResult.data.id;
const selfEmployee = await api(`${base}/me/employee`, employeeToken, tenantId);
if (
  selfEmployee.data?.sourceAppId !== employeeAppId ||
  selfEmployee.data?.employeeId !== employeeId ||
  "fullName" in selfEmployee.data
) {
  throw new Error(`Self Employee lookup returned an unexpected shape: ${JSON.stringify(selfEmployee.data)}`);
}

const template = await api(`${base}/templates`, adminToken, tenantId, {
  method: "POST",
  body: {
    name: "Gateway daily schedule",
    timeZone: "Asia/Ho_Chi_Minh",
    startsAt: "08:00",
    endsAt: "17:00",
  },
  expected: 201,
});
const scheduleDate = new Date(Date.now() + (1500 + Math.floor(Math.random() * 1000)) * 86_400_000)
  .toISOString().slice(0, 10);
const selection = {
  templateId: template.data.id,
  employees: [employeeRef],
  fromDate: scheduleDate,
  toDate: scheduleDate,
  weekdays: [0, 1, 2, 3, 4, 5, 6],
  excludedDates: [],
};
const preview = await api(`${base}/schedules/preview`, adminToken, tenantId, {
  method: "POST", body: selection, expected: 201,
});
if (!preview.data?.canApply || preview.data.count !== 1) {
  throw new Error("Gateway daily preview did not produce one schedulable shift.");
}
const scheduled = await api(`${base}/schedules`, adminToken, tenantId, {
  method: "POST",
  headers: { "Idempotency-Key": crypto.randomUUID() },
  body: { ...selection, previewToken: preview.data.previewToken },
  expected: 201,
});
const dailyShift = scheduled.data?.assignments?.[0];
if (scheduled.data?.count !== 1 || !dailyShift?.id) {
  throw new Error("Gateway daily apply did not persist one shift.");
}
const dailyRange = `fromDate=${scheduleDate}&toDate=${scheduleDate}`;
const managerSchedule = await api(`${base}/schedule?${dailyRange}`, adminToken, tenantId);
const mySchedule = await api(`${base}/schedule/me?${dailyRange}`, employeeToken, tenantId);
if (
  !managerSchedule.data?.items?.some((item) => item.id === dailyShift.id) ||
  !mySchedule.data?.items?.some((item) => item.id === dailyShift.id)
) {
  throw new Error("Gateway daily shift is missing from manager or self schedule.");
}
const detail = await api(`${base}/schedule/${dailyShift.id}`, adminToken, tenantId);
if (detail.data?.id !== dailyShift.id) throw new Error("Gateway daily detail did not match.");
const cancellation = await api(`${base}/schedule/${dailyShift.id}/cancel`, adminToken, tenantId, {
  method: "POST",
  body: { expectedVersion: dailyShift.lockVersion, reason: "Gateway daily schedule E2E" },
  expected: 201,
});
if (cancellation.data?.status !== "cancelled") {
  throw new Error("Gateway daily cancellation did not retain a cancelled shift.");
}
const cancelledDetail = await api(`${base}/schedule/${dailyShift.id}`, adminToken, tenantId);
if (cancelledDetail.data?.status !== "cancelled" || cancelledDetail.data?.history?.length !== 1) {
  throw new Error("Gateway daily cancellation history is missing.");
}

const deniedGrant = await api(
  `/v1/apps/${employeeAppId}/employee-read-grants`,
  approverToken,
  tenantId,
  {
    method: "POST",
    body: {
      targetAppId: attendanceAppId,
      employeeIds: [employeeId],
      targetRoles: ["employee"],
      expiresAt: new Date(Date.now() + 60 * 60_000).toISOString(),
    },
    expected: 403,
  },
);

const now = new Date();
const shiftStart = new Date(
  now.getTime() + 4000 * 24 * 60 * 60_000 + Math.random() * 500 * 24 * 60 * 60_000,
);
const shift = await api(`${base}/shifts`, adminToken, tenantId, {
  method: "POST",
  body: {
    name: `OIDC integration ${now.toISOString()}`,
    timeZone: "Asia/Ho_Chi_Minh",
    startsAt: shiftStart.toISOString(),
    endsAt: new Date(shiftStart.getTime() + 60 * 60_000).toISOString(),
  },
  expected: 201,
});
const assignment = await api(
  `${base}/shifts/${shift.data.id}/assignments`,
  adminToken,
  tenantId,
  { method: "POST", body: employeeRef, expected: 201 },
);
const event = await api(`${base}/events`, employeeToken, tenantId, {
  method: "POST",
  body: { employee: employeeRef, kind: "in", eventAt: new Date().toISOString() },
  headers: { "idempotency-key": crypto.randomUUID() },
  expected: 201,
});
const request = await api(`${base}/requests`, employeeToken, tenantId, {
  method: "POST",
  body: {
    employee: employeeRef,
    type: "correction",
    startsAt: new Date(now.getTime() - 15 * 60_000).toISOString(),
    endsAt: new Date(now.getTime() - 5 * 60_000).toISOString(),
    reason: "Synthetic OIDC integration review",
  },
  expected: 201,
});
const submitted = await api(
  `${base}/requests/${request.data.id}/actions/submit`,
  employeeToken,
  tenantId,
  { method: "POST", body: { expectedVersion: request.data.lockVersion }, expected: 201 },
);
if (leavePending) {
  const inbox = await api(`${base}/requests/inbox`, approverToken, tenantId);
  if (!inbox.data.some((item) => item.id === request.data.id)) {
    throw new Error("Submitted request was not returned in the assigned approver inbox.");
  }
  console.log(JSON.stringify({
    result: "approval-inbox-verified",
    requestId: request.data.id,
    inboxRequestCount: inbox.data.length,
    status: submitted.data.status,
  }));
  process.exit(0);
}
const approved = await api(
  `${base}/requests/${request.data.id}/actions/approve`,
  approverToken,
  tenantId,
  {
    method: "POST",
    body: { expectedVersion: submitted.data.lockVersion },
    expected: 201,
  },
);
const visible = await api(`${base}/events?${range}`, employeeToken, tenantId);
if (!visible.data.some((item) => item.id === event.data.id)) {
  throw new Error("Employee OIDC token did not read its shared event through Gateway.");
}

console.log(JSON.stringify({
  result: "oidc-gateway-flow-verified",
  tenantId,
  employeeMembershipId: employeeMembership.id,
  approverMembershipId: approverMembership.id,
  grantId,
  selfEmployeeRef: {
    sourceAppId: selfEmployee.data.sourceAppId,
    employeeId: selfEmployee.data.employeeId,
  },
  assignmentId: assignment.data.id,
  dailyShiftId: dailyShift.id,
  dailyShiftStatus: cancelledDetail.data.status,
  eventId: event.data.id,
  requestId: request.data.id,
  requestStatus: approved.data.status,
  wrongActorGrantStatus: deniedGrant.status,
}));
