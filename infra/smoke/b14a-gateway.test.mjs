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
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runSmoke } from "./b14a-gateway.mjs";

const source = "550e8400-e29b-41d4-a716-446655440000";
const target = "550e8400-e29b-41d4-a716-446655440001";
const record = "550e8400-e29b-41d4-a716-446655440002";
const material = "550e8400-e29b-41d4-a716-446655440003";
const share = "550e8400-e29b-41d4-a716-446655440004";
const clean = "550e8400-e29b-41d4-a716-446655440005";
const infected = "550e8400-e29b-41d4-a716-446655440006";
const tenant = "550e8400-e29b-41d4-a716-446655440007";
const otherTenant = "550e8400-e29b-41d4-a716-446655440008";

function reply(status, body = {}, headers = {}) {
  return new Response(JSON.stringify(body), { status, headers });
}

test("read-only Gateway smoke records statuses without tokens or response bodies", async () => {
  const evidence = await mkdtemp(join(tmpdir(), "b14a-core-"));
  const calls = [];
  const request = (url, options) => {
    calls.push([url.pathname, options.method, options.headers["x-tenant-id"]]);
    if (url.pathname === "/health") return Promise.resolve(reply(200));
    if (url.pathname === "/v1/me" && !options.headers.authorization)
      return Promise.resolve(
        reply(401, {}, { "www-authenticate": 'Bearer realm="apisix"' }),
      );
    if (
      url.pathname === "/v1/me" &&
      options.headers.authorization === "Bearer not-a-token"
    )
      return Promise.resolve(reply(401));
    return Promise.resolve(reply(200));
  };
  const result = await runSmoke(
    {
      GATEWAY_URL: "http://127.0.0.1:3001",
      ACCESS_TOKEN: "secret-token",
      SOURCE_APP_ID: source,
      TENANT_ID: tenant,
      EVIDENCE_DIR: evidence,
    },
    request,
  );
  assert.equal(result.results.length, 7);
  assert.ok(calls.every(([, method]) => method === "GET"));
  assert.ok(
    calls.every(([, , scope]) => scope === undefined || scope === tenant),
  );
  assert.ok(calls.some(([, , scope]) => scope === tenant));
  const output = await readFile(join(evidence, "gateway.json"), "utf8");
  assert.ok(!output.includes("secret-token"));
  assert.match(output, /"status": "PASS"/);
});

test("disposable Gateway smoke revokes share and checks both ClamAV outcomes", async () => {
  const evidence = await mkdtemp(join(tmpdir(), "b14a-disposable-"));
  const calls = [];
  const request = async (url, options) => {
    calls.push([url.pathname, options.method, options.headers["x-tenant-id"]]);
    const path = url.pathname;
    if (path === "/health") return reply(200);
    if (path === "/v1/me" && !options.headers.authorization)
      return reply(401, {}, { "www-authenticate": 'Bearer realm="apisix"' });
    if (
      path === "/v1/me" &&
      options.headers.authorization === "Bearer not-a-token"
    )
      return reply(401);
    if (options.headers.authorization === "Bearer other-secret")
      return reply(404);
    if (path === `/v1/apps/${source}/materials` && options.method === "POST")
      return reply(201, { id: material });
    if (path === "/v1/app-shares" && options.method === "POST")
      return reply(201, { id: share, revision: 1 });
    if (path === `/v1/app-shares/${share}/revoke`) return reply(200);
    if (path.startsWith(`/v1/apps/${target}/shares/`))
      return reply(
        path.includes(share) && !calls.some(([p]) => p.endsWith("/revoke"))
          ? 200
          : 404,
      );
    if (path === "/v1/files" && options.method === "POST") {
      const uploaded = options.body.get("file");
      const contents = await uploaded.text();
      return reply(
        201,
        contents.includes("EICAR-")
          ? { id: infected, scanStatus: "rejected" }
          : { id: clean, scanStatus: "clean" },
      );
    }
    if (path === `/v1/files/${clean}/download-url`)
      return reply(200, {
        url: `/v1/files/${clean}/content?expires=123&signature=secret`,
      });
    if (path === `/v1/files/${clean}/content`)
      return new Response("B14a clean ", { status: 200 }); // overwritten below
    if (path === `/v1/files/${infected}/download-url`) return reply(404);
    return reply(200);
  };
  // Response body is expected to include the random run ID, so echo the clean
  // multipart file content from the upload instead of a fixed fixture.
  let cleanBody;
  const echo = async (url, options) => {
    if (url.pathname === "/v1/files" && options.method === "POST") {
      const text = await options.body.get("file").text();
      if (!text.includes("EICAR-")) cleanBody = text;
    }
    if (url.pathname === `/v1/files/${clean}/content`)
      return new Response(cleanBody, { status: 200 });
    return request(url, options);
  };
  const result = await runSmoke(
    {
      GATEWAY_URL: "http://127.0.0.1:3101",
      ACCESS_TOKEN: "secret-token",
      SOURCE_APP_ID: source,
      TENANT_ID: tenant,
      TARGET_APP_ID: target,
      TARGET_TOKEN: "target-secret",
      TARGET_ROLE_CODE: "reader",
      FILE_RECORD_ID: record,
      OTHER_TENANT_TOKEN: "other-secret",
      OTHER_TENANT_ID: otherTenant,
      SMOKE_MODE: "disposable",
      SMOKE_DISPOSABLE: "yes",
      SMOKE_PROJECT: "b14a-unit-test",
      EVIDENCE_DIR: evidence,
    },
    echo,
  );
  assert.ok(
    result.results.some(
      (item) => item.label === "clamav.eicar" && item.status === 201,
    ),
  );
  assert.ok(calls.some(([path]) => path === `/v1/app-shares/${share}/revoke`));
  assert.ok(
    calls.some(
      ([path, , scope]) =>
        path === `/v1/apps/${source}/runtime` && scope === otherTenant,
    ),
  );
  const output = await readFile(join(evidence, "gateway.json"), "utf8");
  assert.ok(!output.includes("secret-token"));
  assert.ok(!output.includes("target-secret"));
  assert.ok(!output.includes("other-secret"));
  assert.ok(!output.includes("signature=secret"));
});

test("writes require explicit disposable mode and a loopback Gateway", async () => {
  const config = {
    GATEWAY_URL: "https://gateway.example.test",
    ACCESS_TOKEN: "secret-token",
    SOURCE_APP_ID: source,
    TENANT_ID: tenant,
    TARGET_APP_ID: target,
    TARGET_TOKEN: "target-secret",
    TARGET_ROLE_CODE: "reader",
    FILE_RECORD_ID: record,
    SMOKE_MODE: "disposable",
    SMOKE_DISPOSABLE: "yes",
    SMOKE_PROJECT: "b14a-unit-test",
  };
  await assert.rejects(
    runSmoke(config, () => {
      throw new Error("called");
    }),
    /loopback/,
  );
});

test("revokes an issued share even if the subsequent read fails", async () => {
  const evidence = await mkdtemp(join(tmpdir(), "b14a-cleanup-"));
  const calls = [];
  const request = (url, options) => {
    calls.push(url.pathname);
    if (url.pathname === "/v1/me" && !options.headers.authorization)
      return Promise.resolve(
        reply(401, {}, { "www-authenticate": 'Bearer realm="apisix"' }),
      );
    if (
      url.pathname === "/v1/me" &&
      options.headers.authorization === "Bearer not-a-token"
    )
      return Promise.resolve(reply(401));
    if (options.headers.authorization === "Bearer other-secret")
      return Promise.resolve(reply(404));
    if (
      url.pathname === `/v1/apps/${source}/materials` &&
      options.method === "POST"
    )
      return Promise.resolve(reply(201, { id: material }));
    if (url.pathname === "/v1/app-shares" && options.method === "POST")
      return Promise.resolve(reply(201, { id: share, revision: 1 }));
    if (url.pathname === `/v1/app-shares/${share}/revoke`)
      return Promise.resolve(reply(200));
    if (
      url.pathname === `/v1/apps/${target}/shares/${share}/records/${material}`
    )
      return Promise.resolve(
        reply(calls.includes(`/v1/app-shares/${share}/revoke`) ? 404 : 500),
      );
    if (url.pathname.includes("/shares/") && url.pathname.includes("/records/"))
      return Promise.resolve(reply(404));
    return Promise.resolve(reply(200));
  };
  await assert.rejects(
    runSmoke(
      {
        GATEWAY_URL: "http://127.0.0.1:3101",
        ACCESS_TOKEN: "secret-token",
        SOURCE_APP_ID: source,
        TENANT_ID: tenant,
        TARGET_APP_ID: target,
        TARGET_TOKEN: "target-secret",
        TARGET_ROLE_CODE: "reader",
        FILE_RECORD_ID: record,
        OTHER_TENANT_TOKEN: "other-secret",
        OTHER_TENANT_ID: otherTenant,
        SMOKE_MODE: "disposable",
        SMOKE_DISPOSABLE: "yes",
        SMOKE_PROJECT: "b14a-unit-test",
        EVIDENCE_DIR: evidence,
      },
      request,
    ),
    /share.read/,
  );
  assert.ok(calls.includes(`/v1/app-shares/${share}/revoke`));
  const output = await readFile(join(evidence, "gateway.json"), "utf8");
  assert.match(output, /"status": "FAIL"/);
  assert.ok(!output.includes("secret-token"));
});
