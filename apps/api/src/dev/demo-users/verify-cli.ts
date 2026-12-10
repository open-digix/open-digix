/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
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
