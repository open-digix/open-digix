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

// B14a Gateway smoke. No token, response body, signed URL or prompt is written to evidence.
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function required(env, name) {
  if (!env[name]) throw new Error(`${name} is required`);
  return env[name];
}

function appId(env, name) {
  const value = required(env, name);
  if (!uuid.test(value)) throw new Error(`${name} must be a UUID`);
  return value;
}

function errorCode(body) {
  return typeof body?.error?.code === "string" ? body.error.code : undefined;
}

export async function runSmoke(env = process.env, request = fetch) {
  const base = new URL(required(env, "GATEWAY_URL"));
  if (
    base.pathname !== "/" ||
    base.search ||
    base.hash ||
    base.username ||
    base.password ||
    !["http:", "https:"].includes(base.protocol)
  )
    throw new Error("GATEWAY_URL must be an HTTP(S) origin");
  const token = required(env, "ACCESS_TOKEN");
  const sourceApp = appId(env, "SOURCE_APP_ID");
  const tenantId = appId(env, "TENANT_ID");
  const otherTenantId = env.OTHER_TENANT_TOKEN
    ? appId(env, "OTHER_TENANT_ID")
    : undefined;
  const mode = env.SMOKE_MODE ?? "read-only";
  if (!["read-only", "disposable"].includes(mode))
    throw new Error("Invalid SMOKE_MODE");
  if (mode === "disposable") {
    if (env.SMOKE_DISPOSABLE !== "yes")
      throw new Error("SMOKE_DISPOSABLE=yes is required for writes");
    if (!["localhost", "127.0.0.1", "[::1]"].includes(base.hostname))
      throw new Error("Writable smoke requires a loopback Gateway");
    if (
      base.port === "3001" ||
      !/^b14a-[a-z0-9-]{3,60}$/.test(env.SMOKE_PROJECT ?? "")
    )
      throw new Error(
        "Writable smoke requires a non-default Gateway port and SMOKE_PROJECT=b14a-<isolated-project>",
      );
    appId(env, "TARGET_APP_ID");
    appId(env, "FILE_RECORD_ID");
    required(env, "TARGET_TOKEN");
    required(env, "TARGET_ROLE_CODE");
    required(env, "OTHER_TENANT_TOKEN");
  }
  const results = [];
  let share;
  let failure;
  const runId = randomUUID();

  async function call(label, method, path, accessToken, options = {}) {
    // APISIX limits requests to 10/s with burst 20. Keep real runs below it.
    if (request === fetch)
      await new Promise((resolve) => setTimeout(resolve, 120));
    const started = Date.now();
    const headers = {
      ...(options.body instanceof FormData
        ? {}
        : { "content-type": "application/json" }),
      ...(accessToken
        ? {
            "x-tenant-id":
              accessToken === env.OTHER_TENANT_TOKEN
                ? otherTenantId
                : tenantId,
          }
        : {}),
    };
    if (accessToken) headers.authorization = `Bearer ${accessToken}`;
    if (options.idempotency)
      headers["idempotency-key"] = `${runId}-${options.idempotency}`;
    const response = await request(new URL(path, base), {
      method,
      headers,
      body:
        options.body === undefined
          ? undefined
          : options.body instanceof FormData
            ? options.body
            : JSON.stringify(options.body),
      redirect: "manual",
      signal: AbortSignal.timeout(15000),
    });
    let body;
    if (options.binary) {
      body = new Uint8Array(await response.arrayBuffer());
    } else {
      const text = await response.text();
      try {
        body = JSON.parse(text);
      } catch {
        body = undefined;
      }
    }
    results.push({
      label,
      status: response.status,
      durationMs: Date.now() - started,
      ...(errorCode(body) ? { errorCode: errorCode(body) } : {}),
    });
    return { response, body };
  }

  function expectStatus(label, result, codes) {
    if (!codes.includes(result.response.status))
      throw new Error(
        `${label}: expected ${codes.join("/")}, got ${result.response.status}${errorCode(result.body) ? ` (${errorCode(result.body)})` : ""}`,
      );
    return result.body;
  }

  const read = (label, path, accessToken) =>
    call(label, "GET", path, accessToken);
  const post = (label, path, accessToken, body, idempotency) =>
    call(label, "POST", path, accessToken, { body, idempotency });
  const forbidden = (label, result) => expectStatus(label, result, [403, 404]);
  const materialPath = `/v1/apps/${sourceApp}/materials`;

  try {
    expectStatus(
      "gateway.health",
      await read("gateway.health", "/health"),
      [200],
    );
    const unauthenticated = await read("gateway.auth.missing", "/v1/me");
    expectStatus("gateway.auth.missing", unauthenticated, [401]);
    if (
      !unauthenticated.response.headers
        .get("www-authenticate")
        ?.includes('realm="apisix"')
    )
      throw new Error("Authentication was not rejected by APISIX");
    expectStatus(
      "gateway.auth.invalid",
      await read("gateway.auth.invalid", "/v1/me", "not-a-token"),
      [401],
    );
    expectStatus(
      "gateway.auth.valid",
      await read("gateway.auth.valid", "/v1/me", token),
      [200],
    );
    expectStatus(
      "runtime.apps",
      await read("runtime.apps", "/v1/runtime/apps", token),
      [200],
    );
    expectStatus(
      "runtime.published",
      await read("runtime.published", `/v1/apps/${sourceApp}/runtime`, token),
      [200],
    );
    expectStatus(
      "erp.materials.list",
      await read("erp.materials.list", materialPath, token),
      [200],
    );
    if (env.CRM_APP_ID) {
      const crmApp = appId(env, "CRM_APP_ID");
      expectStatus(
        "crm.customers.list",
        await read(
          "crm.customers.list",
          `/v1/apps/${crmApp}/customers`,
          env.CRM_TOKEN ?? token,
        ),
        [200],
      );
    }
    if (env.OTHER_TENANT_TOKEN)
      forbidden(
        "tenant.isolation",
        await read(
          "tenant.isolation",
          `/v1/apps/${sourceApp}/runtime`,
          env.OTHER_TENANT_TOKEN,
        ),
      );

    if (mode === "disposable") {
      const targetApp = env.TARGET_APP_ID;
      const targetToken = env.TARGET_TOKEN;
      const created = expectStatus(
        "erp.materials.create",
        await post(
          "erp.materials.create",
          materialPath,
          token,
          {
            sku: `B14A-${runId.slice(0, 12)}`,
            name: "B14a smoke material",
            unit: "piece",
          },
          "material",
        ),
        [201],
      );
      if (!uuid.test(created?.id ?? ""))
        throw new Error("Created material ID missing");
      const materialId = created.id;
      expectStatus(
        "erp.materials.get",
        await read("erp.materials.get", `${materialPath}/${materialId}`, token),
        [200],
      );

      const sharedPath = `/v1/apps/${targetApp}/shares`;
      // An unknown share must not expose the material. This is not proof that
      // a previously known grant was revoked.
      forbidden(
        "share.no_grant",
        await read(
          "share.no_grant",
          `${sharedPath}/${randomUUID()}/records/${materialId}`,
          targetToken,
        ),
      );
      const granted = expectStatus(
        "share.grant",
        await post("share.grant", "/v1/app-shares", token, {
          sourceAppId: sourceApp,
          targetAppId: targetApp,
          resourceType: "materials",
          allowedActions: ["read"],
          recordScope: { type: "ids", ids: [materialId] },
          targetRoles: [env.TARGET_ROLE_CODE],
        }),
        [201],
      );
      if (!uuid.test(granted?.id ?? "") || !Number.isInteger(granted?.revision))
        throw new Error("Created share identity/revision missing");
      share = { id: granted.id, revision: granted.revision, materialId };
      const recordPath = `${sharedPath}/${share.id}/records/${materialId}`;
      expectStatus(
        "share.read",
        await read("share.read", recordPath, targetToken),
        [200],
      );
      if (env.OTHER_TENANT_TOKEN)
        forbidden(
          "share.cross_tenant",
          await read("share.cross_tenant", recordPath, env.OTHER_TENANT_TOKEN),
        );

      const cleanText = `B14a clean ${runId}`;
      const cleanForm = new FormData();
      cleanForm.set(
        "file",
        new Blob([cleanText], { type: "text/plain" }),
        "clean.txt",
      );
      const clean = expectStatus(
        "clamav.clean",
        await call(
          "clamav.clean",
          "POST",
          `/v1/files?recordId=${env.FILE_RECORD_ID}`,
          token,
          { body: cleanForm },
        ),
        [201],
      );
      if (clean?.scanStatus !== "clean" || !uuid.test(clean?.id ?? ""))
        throw new Error("ClamAV clean file did not reach clean state");
      const signed = expectStatus(
        "file.signed_url",
        await read(
          "file.signed_url",
          `/v1/files/${clean.id}/download-url`,
          token,
        ),
        [200],
      );
      if (
        typeof signed?.url !== "string" ||
        !signed.url.startsWith(`/v1/files/${clean.id}/content?`)
      )
        throw new Error("Signed URL was not scoped to the uploaded file");
      const content = await call("file.content", "GET", signed.url, token, {
        binary: true,
      });
      expectStatus("file.content", content, [200]);
      if (new TextDecoder().decode(content.body) !== cleanText)
        throw new Error("Clean file content differs");

      const eicar = [
        "X5O!P%@AP[4\\PZX54(P^)7CC)7}",
        "$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*",
      ].join("");
      const infectedForm = new FormData();
      infectedForm.set(
        "file",
        new Blob([eicar], { type: "text/plain" }),
        "eicar.txt",
      );
      const infected = expectStatus(
        "clamav.eicar",
        await call(
          "clamav.eicar",
          "POST",
          `/v1/files?recordId=${env.FILE_RECORD_ID}`,
          token,
          { body: infectedForm },
        ),
        [201],
      );
      if (infected?.scanStatus !== "rejected")
        throw new Error("EICAR was not quarantined");
      forbidden(
        "file.quarantined",
        await read(
          "file.quarantined",
          `/v1/files/${infected.id}/download-url`,
          token,
        ),
      );
    }
  } catch (error) {
    failure = error;
  } finally {
    if (share) {
      try {
        expectStatus(
          "share.revoke",
          await post(
            "share.revoke",
            `/v1/app-shares/${share.id}/revoke`,
            token,
            { expectedRevision: share.revision },
          ),
          [200, 201],
        );
        if (mode === "disposable") {
          forbidden(
            "share.after_revoke",
            await read(
              "share.after_revoke",
              `/v1/apps/${env.TARGET_APP_ID}/shares/${share.id}/records/${share.materialId}`,
              env.TARGET_TOKEN,
            ),
          );
        }
      } catch (cleanupError) {
        failure = failure
          ? new AggregateError(
              [failure, cleanupError],
              "Smoke and cleanup failed",
            )
          : cleanupError;
      }
    }
  }
  const evidence = env.EVIDENCE_DIR ?? `/tmp/opencode/b14a-gateway-${runId}`;
  await mkdir(evidence, { recursive: true, mode: 0o700 });
  await writeFile(
    `${evidence}/gateway.json`,
    JSON.stringify(
      {
        runUtc: new Date().toISOString(),
        sourceCommit: env.SOURCE_COMMIT ?? "unverified",
        mode,
        gatewayOrigin: base.origin,
        tests: results,
        status: failure ? "FAIL" : "PASS",
        ...(failure
          ? {
              failure:
                "request or assertion failed; inspect the last safe test status",
            }
          : {}),
        note:
          mode === "disposable"
            ? "Material/file fixtures remain in disposable storage; revoke is attempted; destroy isolated stack after run."
            : "Read-only checks only; ClamAV and share mutations not exercised.",
      },
      null,
      2,
    ),
    { mode: 0o600 },
  );
  if (failure) throw failure;
  return { results, evidence };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  runSmoke()
    .then(({ results, evidence }) => {
      for (const item of results)
        console.log(`PASS ${item.label}: ${item.status}`);
      console.log(`Evidence: ${evidence}/gateway.json`);
    })
    .catch((error) => {
      console.error(
        `FAIL B14a Gateway smoke: ${error instanceof AggregateError ? "smoke and cleanup failed" : error.message}`,
      );
      process.exitCode = 1;
    });
}
