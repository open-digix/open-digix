/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { formatAssignSummaryTable, runDemoUsersAssign } from './assign';

function parseArgs(argv: readonly string[]): {
  dryRun: boolean;
  manifestPath?: string;
} {
  let dryRun = false;
  let manifestPath: string | undefined;
  for (const arg of argv) {
    if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg.startsWith('--manifest=')) {
      manifestPath = arg.slice('--manifest='.length);
    }
  }
  return { dryRun, manifestPath };
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const summary = await runDemoUsersAssign({
    dryRun: args.dryRun,
    manifestPath: args.manifestPath,
  });
  console.log(formatAssignSummaryTable(summary));
}

void main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'Unknown error';
  console.error(`FAIL demo:users:assign: ${message}`);
  process.exitCode = 1;
});
