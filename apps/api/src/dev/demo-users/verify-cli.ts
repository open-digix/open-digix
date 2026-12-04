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

import { formatVerifySummaryTable, runDemoUsersVerify } from './verify';

function parseArgs(argv: readonly string[]): {
  phase: 'seed' | 'all';
  skipHttp: boolean;
  manifestPath?: string;
} {
  let phase: 'seed' | 'all' = 'all';
  let skipHttp = false;
  let manifestPath: string | undefined;
  for (const arg of argv) {
    if (arg === '--phase=seed') {
      phase = 'seed';
    } else if (arg === '--phase=all') {
      phase = 'all';
    } else if (arg === '--skip-http') {
      skipHttp = true;
    } else if (arg.startsWith('--manifest=')) {
      manifestPath = arg.slice('--manifest='.length);
    }
  }
  return { phase, skipHttp, manifestPath };
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const summary = await runDemoUsersVerify({
    phase: args.phase,
    skipHttp: args.skipHttp,
    manifestPath: args.manifestPath,
  });
  console.log(formatVerifySummaryTable(summary));
  if (!summary.ok) {
    process.exitCode = 1;
  }
}

void main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'Unknown error';
  console.error(`FAIL demo:users:verify: ${message}`);
  process.exitCode = 1;
});
