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
