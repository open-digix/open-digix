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

import { BadRequestException } from '@nestjs/common';
import {
  advanceInput,
  contactInput,
  customerInput,
  pageInput,
  writeKey,
} from './crm.input';

describe('CRM input', () => {
  it('normalizes customer fields and rejects unknown body fields', () => {
    expect(customerInput({ customerCode: ' A ', name: ' Alice ' })).toEqual({
      customerCode: 'A',
      name: 'Alice',
    });
    expect(() =>
      customerInput({ customerCode: 'A', name: 'Alice', tenantId: 'other' }),
    ).toThrow(BadRequestException);
  });

  it('rejects invalid contact email and stage transitions', () => {
    expect(() =>
      contactInput({ name: 'Alice', email: 'not-an-email' }),
    ).toThrow(BadRequestException);
    expect(advanceInput({ expectedStage: 'won', expectedVersion: 4 })).toEqual({
      expectedStage: 'won',
      expectedVersion: 4,
    });
    expect(() =>
      advanceInput({ expectedStage: 'new', expectedVersion: 0 }),
    ).toThrow(BadRequestException);
  });

  it('bounds pagination and requires an idempotency key', () => {
    expect(pageInput()).toEqual({ limit: 20, cursor: null });
    expect(() => pageInput('101')).toThrow(BadRequestException);
    expect(() => pageInput('20', 'invalid')).toThrow(BadRequestException);
    expect(() => writeKey(' ')).toThrow(BadRequestException);
  });
});
