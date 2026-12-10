/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { NestFactory } from '@nestjs/core';
import { AiWorkerModule } from './ai-worker.module';
import { AiIndexWorker } from './ai-index.worker';

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AiWorkerModule, {
    logger: ['error', 'warn'],
    abortOnError: false,
  });
  const worker = app.get(AiIndexWorker);
  const stop = () => {
    void worker.stop();
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  try {
    await worker.start();
  } finally {
    process.removeListener('SIGINT', stop);
    process.removeListener('SIGTERM', stop);
    await app.close();
  }
}

if (require.main === module) {
  void main().catch(() => {
    console.error('AI_WORKER_START_FAILED');
    process.exitCode = 1;
  });
}
