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

// Local, offline configuration check. Never print credentials or account IDs.
import { readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";

const EMBEDDING = "@cf/baai/bge-m3";
const INFERENCE = "@cf/aisingapore/gemma-sea-lion-v4-27b-it";

export function parseEnv(text) {
  const values = {};
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z_0-9]*)=(.*)$/);
    if (!match) continue;
    let value = match[2].trim();
    if (
      value.length >= 2 &&
      ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'")))
    ) {
      value = value.slice(1, -1);
    }
    values[match[1]] = value;
  }
  return values;
}

export function checkConfig(env) {
  const issues = [];
  if (env.AI_PROVIDER !== "cloudflare") issues.push("AI_PROVIDER must be cloudflare");
  if (!/^[a-fA-F0-9]{32}$/.test(env.AI_CLOUDFLARE_ACCOUNT_ID ?? ""))
    issues.push("AI_CLOUDFLARE_ACCOUNT_ID must be a 32-character hex ID");
  let hasSecretFile = false;
  if (env.AI_API_KEY_FILE_HOST || env.AI_API_KEY_FILE) {
    try {
      hasSecretFile = statSync(env.AI_API_KEY_FILE_HOST || env.AI_API_KEY_FILE).isFile();
    } catch {
      // Never report the private path.
    }
  }
  if (!env.AI_API_KEY && !hasSecretFile)
    issues.push("No AI token is available from a deployment secret file or environment");
  if (env.AI_EMBEDDING_MODEL !== EMBEDDING)
    issues.push("AI_EMBEDDING_MODEL does not match the selected model");
  if (env.AI_INFERENCE_MODEL !== INFERENCE)
    issues.push("AI_INFERENCE_MODEL does not match the selected model");
  if (env.AI_EMBEDDING_DIMENSIONS !== "1024")
    issues.push("AI_EMBEDDING_DIMENSIONS must be 1024 for the selected embedding model");
  if (env.AI_PROVIDER_APPROVED !== "true")
    issues.push("AI_PROVIDER_APPROVED is not true (requires external approval first)");
  if (env.AI_ENABLED !== "true")
    issues.push("AI_ENABLED is not true");
  return issues;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  // The env file contains local settings only; deployment secrets should be
  // injected via process environment. Do not dump either source to output.
  const file = process.argv[2] ?? ".env";
  let local;
  try {
    local = parseEnv(readFileSync(file, "utf8"));
  } catch {
    console.error("Cannot read local configuration file.");
    process.exitCode = 1;
  }
  if (local) {
    const env = { ...local, ...process.env };
    const issues = checkConfig(env);
    for (const issue of issues) console.log(`NOT READY: ${issue}`);
    if (!issues.length)
      console.log("Configuration shape OK; live AI and provider approval NOT verified.");
    console.log(
      "Manual gates: approved account/data terms, rotated token, isolated API+worker egress, AI migrations/index and Gateway AI-on tests.",
    );
    if (issues.length) process.exitCode = 1;
  }
}
