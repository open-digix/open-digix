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
  parseAiGrantBody,
  parseAiGrantId,
  parseAiMaterialLinkBody,
  parseAiSourceSelectionBody,
  requireAiIdempotencyKey,
} from './ai-source.input';

describe('AI source input', () => {
  it('accepts the two explicit source selection shapes', () => {
    expect(
      parseAiSourceSelectionBody({
        kind: 'published_config',
        readerRoleIds: ['550e8400-e29b-41d4-a716-446655440000'],
      }),
    ).toEqual({
      kind: 'published_config',
      readerRoleIds: ['550e8400-e29b-41d4-a716-446655440000'],
    });
    expect(
      parseAiSourceSelectionBody({
        kind: 'file',
        fileId: '550e8400-e29b-41d4-a716-446655440001',
        readerRoleIds: ['550e8400-e29b-41d4-a716-446655440000'],
      }),
    ).toMatchObject({ kind: 'file' });
  });

  it('rejects extra fields and missing idempotency keys', () => {
    expect(() =>
      parseAiSourceSelectionBody({
        kind: 'published_config',
        readerRoleIds: ['550e8400-e29b-41d4-a716-446655440000'],
        applicationId: 'client-controlled',
      }),
    ).toThrow(BadRequestException);
    expect(() => requireAiIdempotencyKey(undefined)).toThrow(
      BadRequestException,
    );
  });

  it('validates grant and grant identifiers', () => {
    expect(
      parseAiGrantBody({
        targetApplicationId: '550e8400-e29b-41d4-a716-446655440002',
        shareId: '550e8400-e29b-41d4-a716-446655440003',
      }),
    ).toEqual({
      targetApplicationId: '550e8400-e29b-41d4-a716-446655440002',
      shareId: '550e8400-e29b-41d4-a716-446655440003',
    });
    expect(() => parseAiGrantId('not-a-uuid')).toThrow(BadRequestException);
  });

  it('accepts only a material UUID for an explicit file-to-material link', () => {
    expect(
      parseAiMaterialLinkBody({
        materialId: '550e8400-e29b-41d4-a716-446655440004',
      }),
    ).toBe('550e8400-e29b-41d4-a716-446655440004');
    expect(() =>
      parseAiMaterialLinkBody({
        materialId: '550e8400-e29b-41d4-a716-446655440004',
        recordId: 'client-controlled',
      }),
    ).toThrow(BadRequestException);
  });
});
