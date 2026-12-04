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

import { validateBuilderFields } from './builder-field.validator';
import type { BuilderFieldDefinition } from './builder.types';

describe('validateBuilderFields', () => {
  it('accepts valid fields', () => {
    expect(
      validateBuilderFields([
        {
          id: 'request_title',
          type: 'string',
          required: true,
          min: 3,
          max: 120,
        },
        {
          id: 'decision',
          type: 'enum',
          required: false,
          options: ['approved', 'rejected'],
        },
      ]),
    ).toEqual([]);
  });

  it('rejects duplicate field identifiers', () => {
    const fields: BuilderFieldDefinition[] = [
      { id: 'amount', type: 'integer', required: true },
      { id: 'amount', type: 'integer', required: false },
    ];

    expect(validateBuilderFields(fields)).toContainEqual(
      expect.objectContaining({
        code: 'DUPLICATE_FIELD',
        path: '/fields/1/id',
      }),
    );
  });

  it('checks supported and ordered field bounds', () => {
    const fields: BuilderFieldDefinition[] = [
      { id: 'active', type: 'boolean', required: true, min: 1 },
      {
        id: 'description',
        type: 'string',
        required: true,
        min: 100,
        max: 10,
      },
    ];

    const codes = validateBuilderFields(fields).map(({ code }) => code);

    expect(codes).toEqual(
      expect.arrayContaining([
        'FIELD_BOUNDS_NOT_SUPPORTED',
        'INVALID_FIELD_BOUNDS',
      ]),
    );
  });

  it('requires options only for enum fields', () => {
    const fields: BuilderFieldDefinition[] = [
      { id: 'decision', type: 'enum', required: true },
      {
        id: 'title',
        type: 'string',
        required: true,
        options: ['unexpected'],
      },
    ];

    const codes = validateBuilderFields(fields).map(({ code }) => code);

    expect(codes).toEqual(
      expect.arrayContaining([
        'ENUM_OPTIONS_REQUIRED',
        'FIELD_OPTIONS_NOT_SUPPORTED',
      ]),
    );
  });
});
