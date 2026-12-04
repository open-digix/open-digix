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

import {
  BadRequestException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  parseCreateMaterialBody,
  parseUpdateMaterialNoteBody,
  parseListMaterialsQuery,
  requireIdempotencyKey,
} from './materials.input';

describe('materials input', () => {
  it('normalizes a valid material body', () => {
    expect(
      parseCreateMaterialBody({
        sku: ' MAT-001 ',
        name: ' Laptop ',
        unit: ' piece ',
        note: ' Demo ',
      }),
    ).toEqual({ sku: 'MAT-001', name: 'Laptop', unit: 'piece', note: 'Demo' });
  });

  it('rejects unknown properties and invalid values', () => {
    expect(() =>
      parseCreateMaterialBody({
        sku: '',
        name: 'x',
        unit: 'piece',
        extra: true,
      }),
    ).toThrow(BadRequestException);
  });

  it('requires a positive expected version', () => {
    expect(() =>
      parseUpdateMaterialNoteBody({ note: 'new', expectedVersion: '1' }),
    ).toThrow(BadRequestException);
  });

  it('validates idempotency keys and list limits', () => {
    expect(() => requireIdempotencyKey(undefined)).toThrow(
      UnprocessableEntityException,
    );
    expect(parseListMaterialsQuery({ limit: '25' })).toEqual({ limit: 25 });
    expect(() => parseListMaterialsQuery({ limit: '101' })).toThrow(
      UnprocessableEntityException,
    );
  });

  it('parses and rejects pagination cursors', () => {
    const cursor = Buffer.from(
      JSON.stringify({
        createdAt: '2026-11-28T10:00:00.123456+00:00',
        id: '11111111-1111-4111-8111-111111111111',
      }),
      'utf8',
    ).toString('base64url');

    expect(parseListMaterialsQuery({ cursor })).toMatchObject({
      limit: 20,
      cursor: {
        id: '11111111-1111-4111-8111-111111111111',
      },
    });
    expect(() => parseListMaterialsQuery({ cursor: 'broken' })).toThrow(
      UnprocessableEntityException,
    );
  });
});
