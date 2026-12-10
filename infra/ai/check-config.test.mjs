/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { test } from "node:test";
import { strict as assert } from "node:assert";
import { writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { checkConfig, parseEnv } from "./check-config.mjs";

test("parses simple local configuration without exposing values", () => {
  assert.deepEqual(parseEnv('AI_ENABLED="false"\n# comment\nAI_API_KEY=private-token\n'), {
    AI_ENABLED: "false",
    AI_API_KEY: "private-token",
  });
});

test("selected Cloudflare configuration requires 1024 dimensions", () => {
  const valid = {
    AI_ENABLED: "true",
    AI_PROVIDER: "cloudflare",
    AI_PROVIDER_APPROVED: "true",
    AI_API_KEY: "do-not-print-this",
    AI_CLOUDFLARE_ACCOUNT_ID: "a".repeat(32),
    AI_EMBEDDING_MODEL: "@cf/baai/bge-m3",
    AI_INFERENCE_MODEL: "@cf/aisingapore/gemma-sea-lion-v4-27b-it",
    AI_EMBEDDING_DIMENSIONS: "1024",
  };
  assert.deepEqual(checkConfig(valid), []);
  assert.match(checkConfig({ ...valid, AI_EMBEDDING_DIMENSIONS: "384" }).join(), /1024/);
  assert.match(checkConfig({ ...valid, AI_CLOUDFLARE_ACCOUNT_ID: "bad" }).join(), /32-character/);
  assert.ok(checkConfig({ ...valid, AI_ENABLED: "false" }).length);
  assert.ok(checkConfig({ ...valid, AI_PROVIDER_APPROVED: "false" }).length);
  assert.doesNotMatch(checkConfig({}).join(), /do-not-print-this/);
  const directory = mkdtempSync(join(tmpdir(), "digix-preflight-"));
  try {
    const file = join(directory, "secret");
    writeFileSync(file, "synthetic", { mode: 0o600 });
    assert.deepEqual(checkConfig({ ...valid, AI_API_KEY: "", AI_API_KEY_FILE_HOST: file }), []);
  } finally {
    rmSync(directory, { recursive: true });
  }
});
