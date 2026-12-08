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
 * Attendance integration gate: read-only checks against a separately deployed
 * APISIX Gateway. This script never provisions grants or mutates attendance.
 */
import { pathToFileURL } from "node:url";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function smokeConfig(env) {
  const required = [
    "ATTENDANCE_GATEWAY_URL",
    "ATTENDANCE_TENANT_ID",
    "ATTENDANCE_APP_ID",
    "ATTENDANCE_SOURCE_APP_ID",
    "ATTENDANCE_EMPLOYEE_ID",
    "ATTENDANCE_SELF_TOKEN",
    "ATTENDANCE_APPROVER_TOKEN",
    "ATTENDANCE_FROM",
    "ATTENDANCE_TO",
    "ATTENDANCE_ASSIGNMENT_ID",
    "ATTENDANCE_EVENT_ID",
    "ATTENDANCE_REQUEST_ID",
    "ATTENDANCE_GRANT_STATE",
  ];
  const missing = required.filter((key) => !env[key]?.trim());
  if (missing.length) {
    throw new Error(`Missing integration variables: ${missing.join(", ")}`);
  }
  if (env.ATTENDANCE_INTEGRATION_ONLY !== "YES") {
    throw new Error("Set ATTENDANCE_INTEGRATION_ONLY=YES for a separate integration environment.");
  }
  const base = new URL(env.ATTENDANCE_GATEWAY_URL);
  if (!["https:", "http:"].includes(base.protocol) ||
      base.username || base.password || base.search || base.hash ||
      base.pathname !== "/") {
    throw new Error("ATTENDANCE_GATEWAY_URL must be an origin without credentials or path.");
  }
  if (base.hostname === "api" || base.port === "3000") {
    throw new Error("Use APISIX Gateway, not the API service directly.");
  }
  for (const key of [
    "ATTENDANCE_TENANT_ID", "ATTENDANCE_APP_ID",
    "ATTENDANCE_SOURCE_APP_ID", "ATTENDANCE_EMPLOYEE_ID",
    "ATTENDANCE_ASSIGNMENT_ID", "ATTENDANCE_EVENT_ID",
    "ATTENDANCE_REQUEST_ID",
  ]) {
    if (!UUID.test(env[key])) throw new Error(`${key} must be a UUID.`);
  }
  const from = Date.parse(env.ATTENDANCE_FROM);
  const to = Date.parse(env.ATTENDANCE_TO);
  if (!Number.isFinite(from) || !Number.isFinite(to) || from >= to ||
      !/(Z|[+-]\d{2}:\d{2})$/.test(env.ATTENDANCE_FROM) ||
      !/(Z|[+-]\d{2}:\d{2})$/.test(env.ATTENDANCE_TO)) {
    throw new Error("ATTENDANCE_FROM/TO must be an increasing interval with explicit offsets.");
  }
  if (!["granted", "revoked"].includes(env.ATTENDANCE_GRANT_STATE)) {
    throw new Error("ATTENDANCE_GRANT_STATE must be granted or revoked.");
  }
  if (env.ATTENDANCE_APP_ID === env.ATTENDANCE_SOURCE_APP_ID) {
    throw new Error("Employee source and Attendance target must be distinct apps.");
  }
  if (env.ATTENDANCE_SELF_TOKEN === env.ATTENDANCE_APPROVER_TOKEN) {
    throw new Error("Self and approver must use distinct OIDC tokens.");
  }
  return {
    gateway: base.origin,
    tenantId: env.ATTENDANCE_TENANT_ID,
    appId: env.ATTENDANCE_APP_ID,
    sourceAppId: env.ATTENDANCE_SOURCE_APP_ID,
    employeeId: env.ATTENDANCE_EMPLOYEE_ID,
    selfToken: env.ATTENDANCE_SELF_TOKEN,
    approverToken: env.ATTENDANCE_APPROVER_TOKEN,
    from: env.ATTENDANCE_FROM,
    to: env.ATTENDANCE_TO,
    assignmentId: env.ATTENDANCE_ASSIGNMENT_ID,
    eventId: env.ATTENDANCE_EVENT_ID,
    requestId: env.ATTENDANCE_REQUEST_ID,
    state: env.ATTENDANCE_GRANT_STATE,
  };
}

export async function runAttendanceGatewaySmoke(config, fetcher = fetch) {
  async function get(path, token) {
    const response = await fetcher(new URL(path, config.gateway), {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        "X-Tenant-Id": config.tenantId,
      },
      cache: "no-store",
    });
    if (!response.ok) {
      throw new Error(`Gateway GET ${new URL(path, config.gateway).pathname}: HTTP ${response.status}`);
    }
    return response.json();
  }
  const context = await get("/v1/me", config.selfToken);
  const selfMembership = context.memberships?.find((item) =>
    item.tenant?.id === config.tenantId && item.status === "active",
  );
  if (!selfMembership?.id) {
    throw new Error("OIDC self token has no active membership in this tenant.");
  }
  const approverContext = await get("/v1/me", config.approverToken);
  const approverMembership = approverContext.memberships?.find((item) =>
    item.tenant?.id === config.tenantId && item.status === "active",
  );
  if (!approverMembership?.id) {
    throw new Error("OIDC approver token has no active membership in this tenant.");
  }
  if (!context.user?.id || !approverContext.user?.id ||
      selfMembership.id === approverMembership.id ||
      context.user?.id === approverContext.user?.id) {
    throw new Error("Self and approver must be distinct OIDC identities.");
  }
  const base = `/v1/apps/${config.appId}/attendance`;
  const query = new URLSearchParams({ from: config.from, to: config.to });
  const [assignments, events, requests] = await Promise.all([
    get(`${base}/assignments?${query}`, config.selfToken),
    get(`${base}/events?${query}`, config.selfToken),
    get(`${base}/requests?${query}`, config.approverToken),
  ]);
  if (![assignments, events, requests].every(Array.isArray)) {
    throw new Error("Attendance Gateway list response is not an array.");
  }
  const checks = [
    ["assignment", assignments, config.assignmentId],
    ["event", events, config.eventId],
    ["request", requests, config.requestId],
  ];
  for (const [kind, rows, id] of checks) {
    const matched = rows.find((row) => row.id === id);
    if (config.state === "revoked" && matched) {
      throw new Error(`Revoked Employee grant still exposes ${kind} ${id}.`);
    }
    if (config.state === "granted") {
      if (!matched) throw new Error(`Expected shared ${kind} ${id} is not readable.`);
      if (matched.employee?.sourceAppId !== config.sourceAppId ||
          matched.employee?.employeeId !== config.employeeId) {
        throw new Error(`Shared ${kind} has the wrong Employee source reference.`);
      }
    }
  }
  return {
    state: config.state,
    tenantId: config.tenantId,
    appId: config.appId,
    checked: checks.map(([kind]) => kind),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const result = await runAttendanceGatewaySmoke(smokeConfig(process.env));
    console.log(`Attendance Gateway ${result.state}: ${result.checked.join(", ")} verified.`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Attendance smoke failed.");
    process.exitCode = 1;
  }
}
