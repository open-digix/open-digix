/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { formatDemoDataSummary, runDemoDataSeed } from './seed';

const dryRun = process.argv.includes('--dry-run');
const showcase = process.argv.includes('--showcase');

runDemoDataSeed({ dryRun, showcase })
  .then((summary) => {
    console.log(formatDemoDataSummary(summary));
  })
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
