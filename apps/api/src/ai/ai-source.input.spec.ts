/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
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
