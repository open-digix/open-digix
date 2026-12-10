/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { formatSeedSummaryTable, runDemoUsersSeed } from './seed';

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
  const summary = await runDemoUsersSeed({
    dryRun: args.dryRun,
    manifestPath: args.manifestPath,
  });
  console.log(formatSeedSummaryTable(summary));
  if (summary.hasMismatch) {
    process.exitCode = 1;
  }
}

void main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'Unknown error';
  console.error(`FAIL demo:users:seed: ${message}`);
  process.exitCode = 1;
});
