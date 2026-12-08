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

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  smokeConfig,
  runAttendanceGatewaySmoke,
} from "./attendance-gateway-smoke.mjs";

const values = {
  ATTENDANCE_INTEGRATION_ONLY: "YES",
  ATTENDANCE_GATEWAY_URL: "http://127.0.0.1:3001",
  ATTENDANCE_TENANT_ID: "11111111-1111-4111-8111-111111111110",
  ATTENDANCE_APP_ID: "a1000000-0000-4000-8000-000000000001",
  ATTENDANCE_SOURCE_APP_ID: "a1000000-0000-4000-8000-000000000002",
  ATTENDANCE_EMPLOYEE_ID: "e1000000-0000-4000-8000-000000000001",
  ATTENDANCE_ASSIGNMENT_ID: "b1000000-0000-4000-8000-000000000001",
  ATTENDANCE_EVENT_ID: "c1000000-0000-4000-8000-000000000001",
  ATTENDANCE_REQUEST_ID: "d1000000-0000-4000-8000-000000000001",
  ATTENDANCE_SELF_TOKEN: "self-secret",
  ATTENDANCE_APPROVER_TOKEN: "approver-secret",
  ATTENDANCE_FROM: "2026-12-01T00:00:00Z",
  ATTENDANCE_TO: "2027-01-01T00:00:00Z",
  ATTENDANCE_GRANT_STATE: "granted",
};

function fixture(state = "granted") {
  const calls = [];
  const fetcher = async (url, options) => {
    calls.push({ url: url.toString(), options });
    assert.equal(options.method, "GET");
    assert.equal(options.headers["X-Tenant-Id"], values.ATTENDANCE_TENANT_ID);
    const path = url.pathname;
    const token = options.headers.Authorization;
    const memberId = token === "Bearer self-secret"
      ? "f1000000-0000-4000-8000-000000000001"
      : "f1000000-0000-4000-8000-000000000002";
    const member = {
      user: { id: memberId },
      memberships: [{
        id: memberId,
        tenant: { id: values.ATTENDANCE_TENANT_ID },
        status: "active",
      }],
    };
    const employee = {
      sourceAppId: values.ATTENDANCE_SOURCE_APP_ID,
      employeeId: values.ATTENDANCE_EMPLOYEE_ID,
    };
    if (path === "/v1/me") {
      assert.ok(["Bearer self-secret", "Bearer approver-secret"].includes(token));
      return Response.json(member);
    }
    if (path.endsWith("/requests")) {
      assert.equal(token, "Bearer approver-secret");
    } else {
      assert.equal(token, "Bearer self-secret");
    }
    if (state === "revoked") return Response.json([]);
    const id = path.endsWith("/assignments")
      ? values.ATTENDANCE_ASSIGNMENT_ID
      : path.endsWith("/events")
        ? values.ATTENDANCE_EVENT_ID
        : values.ATTENDANCE_REQUEST_ID;
    return Response.json([{ id, employee }]);
  };
  return { calls, fetcher };
}

test("refuses missing opt-in, direct API, invalid IDs and absent tokens", () => {
  assert.throws(() => smokeConfig({ ...values, ATTENDANCE_INTEGRATION_ONLY: "" }),
    /INTEGRATION_ONLY/);
  assert.throws(() => smokeConfig({ ...values, ATTENDANCE_GATEWAY_URL: "http://api:3000" }),
    /Gateway/);
  assert.throws(() => smokeConfig({ ...values, ATTENDANCE_EMPLOYEE_ID: "wrong" }),
    /UUID/);
  assert.throws(() => smokeConfig({ ...values, ATTENDANCE_SELF_TOKEN: "" }),
    /SELF_TOKEN/);
  assert.throws(() => smokeConfig({
    ...values,
    ATTENDANCE_APPROVER_TOKEN: values.ATTENDANCE_SELF_TOKEN,
  }), /distinct OIDC tokens/);
});

test("checks granted source references through the read-only Gateway transport", async () => {
  const { calls, fetcher } = fixture();
  const result = await runAttendanceGatewaySmoke(smokeConfig(values), fetcher);
  assert.deepEqual(result.checked, ["assignment", "event", "request"]);
  assert.equal(calls.length, 5);
  assert.ok(calls.some(({ url }) => url.includes("from=2026-12-01T00%3A00%3A00Z")));
  assert.ok(calls.every(({ options }) => options.method === "GET"));
  assert.equal(JSON.stringify(result).includes("secret"), false);
});

test("checks revoked access and fails if any previously shared record leaks", async () => {
  const config = smokeConfig({ ...values, ATTENDANCE_GRANT_STATE: "revoked" });
  const { fetcher } = fixture("revoked");
  assert.equal((await runAttendanceGatewaySmoke(config, fetcher)).state, "revoked");
  await assert.rejects(
    runAttendanceGatewaySmoke(config, fixture().fetcher),
    /Revoked Employee grant still exposes assignment/,
  );
});

test("fails when the Gateway does not return authorized API responses", async () => {
  await assert.rejects(
    runAttendanceGatewaySmoke(smokeConfig(values), async () =>
      Response.json({ error: { code: "APP_PERMISSION_REQUIRED" } }, { status: 403 })),
    /HTTP 403/,
  );
});

test("rejects different tokens for the same OIDC actor before reading Attendance", async () => {
  const calls = [];
  await assert.rejects(
    runAttendanceGatewaySmoke(smokeConfig(values), async (url) => {
      calls.push(url.pathname);
      return Response.json({
        user: { id: "f1000000-0000-4000-8000-000000000001" },
        memberships: [{
          id: "f1000000-0000-4000-8000-000000000001",
          tenant: { id: values.ATTENDANCE_TENANT_ID },
          status: "active",
        }],
      });
    }),
    /distinct OIDC identities/,
  );
  assert.deepEqual(calls, ["/v1/me", "/v1/me"]);
});
