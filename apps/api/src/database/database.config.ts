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

import type { PoolConfig } from 'pg';

function readPort(value: string | undefined): number {
  const port = Number(value ?? 5432);

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('DB_PORT must be an integer between 1 and 65535');
  }

  return port;
}

export function getDatabaseConfig(): PoolConfig {
  return {
    host: process.env.DB_HOST ?? 'localhost',
    port: readPort(process.env.DB_PORT),
    user: process.env.DB_USER ?? 'digix',
    database: process.env.DB_NAME ?? 'digix',
    password: process.env.DB_PASSWORD,
    connectionTimeoutMillis: 2000,
  };
}
