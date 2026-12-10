/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { readFileSync } from 'node:fs';
import http from 'node:http';
import { runSmoke } from '/tmp/b14a-gateway.mjs';

const fixture = JSON.parse(readFileSync('/tmp/b14a-d3-fixture.json', 'utf8'));
const mode = process.argv[2] ?? 'read-only';
// This isolated Docker environment has no published loopback ports. Bind a
// loopback-only reverse proxy within the API container to the gateway service.
const server = http.createServer((incoming, outgoing) => {
  const upstream = http.request(
    `http://gateway:9080${incoming.url}`,
    {
      method: incoming.method,
      headers: { ...incoming.headers, host: 'gateway:9080' },
    },
    (response) => {
      outgoing.writeHead(response.statusCode, response.headers);
      response.pipe(outgoing);
    },
  );
  upstream.on('error', () => {
    if (!outgoing.headersSent) outgoing.writeHead(502);
    outgoing.end();
  });
  incoming.pipe(upstream);
});
await new Promise((resolve) => server.listen(3901, '127.0.0.1', resolve));
const env = {
  GATEWAY_URL: 'http://127.0.0.1:3901',
  SOURCE_COMMIT: process.env.SOURCE_COMMIT ?? 'unverified',
  TENANT_ID: fixture.tenants.owner,
  OTHER_TENANT_ID: fixture.tenants.other,
  SOURCE_APP_ID: fixture.apps.erpApp,
  CRM_APP_ID: fixture.apps.crmApp,
  TARGET_APP_ID: fixture.apps.crmApp,
  FILE_RECORD_ID: fixture.apps.record,
  TARGET_ROLE_CODE: 'b14a_reader',
  ACCESS_TOKEN: fixture.tokens.owner,
  CRM_TOKEN: fixture.tokens.reader,
  TARGET_TOKEN: fixture.tokens.reader,
  OTHER_TENANT_TOKEN: fixture.tokens.other,
  EVIDENCE_DIR: `/tmp/b14a-d3-${(process.env.SOURCE_COMMIT ?? 'unverified').slice(0, 8)}-${mode}`,
  SMOKE_MODE: mode,
  ...(mode === 'disposable'
    ? { SMOKE_PROJECT: 'b14a-manual-d2-01', SMOKE_DISPOSABLE: 'yes' }
    : {}),
};
try {
  const { results, evidence } = await runSmoke(env);
  console.log(`${mode}: PASS ${results.length} cases; evidence ${evidence}/gateway.json`);
} catch (error) {
  console.error(`${mode}: FAIL ${error instanceof AggregateError ? 'smoke and cleanup' : error.message}`);
  process.exitCode = 1;
} finally {
  server.close();
}
