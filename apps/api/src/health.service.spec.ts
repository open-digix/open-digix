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

import { ServiceUnavailableException } from '@nestjs/common';
import type { Pool } from 'pg';
import { HealthService } from './health.service';

describe('HealthService', () => {
  let pool: { query: jest.Mock };

  beforeEach(() => {
    pool = { query: jest.fn() };
  });

  it('reports healthy only after querying the database', async () => {
    pool.query.mockResolvedValue({});
    const service = new HealthService(pool as unknown as Pool);

    await expect(service.check()).resolves.toEqual({
      status: 'ok',
      database: 'ok',
    });
    expect(pool.query).toHaveBeenCalledWith('SELECT 1');
  });

  it('returns an unavailable error when the database cannot be reached', async () => {
    pool.query.mockRejectedValue(new Error('db down'));
    const service = new HealthService(pool as unknown as Pool);

    await expect(service.check()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});
