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
  appShareExpectedRevision,
  appShareMutationInput,
  appShareUpdateInput,
} from './app-share.input';

const sourceAppId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const targetAppId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const recordId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

describe('app share input', () => {
  it('parses the public recordScope contract', () => {
    expect(
      appShareMutationInput({
        sourceAppId,
        targetAppId,
        resourceType: 'materials',
        allowedActions: ['read', 'write'],
        writeActions: ['update_note'],
        recordScope: { type: 'ids', ids: [recordId] },
        targetRoles: ['sales'],
      }),
    ).toEqual({
      sourceApplicationId: sourceAppId,
      targetApplicationId: targetAppId,
      resourceType: 'materials',
      allowedActions: ['read', 'write'],
      writeActions: ['update_note'],
      recordIds: [recordId],
      targetRoles: ['sales'],
    });
  });

  it('rejects an unsupported scope type', () => {
    expect(() =>
      appShareMutationInput({
        sourceAppId,
        targetAppId,
        resourceType: 'materials',
        allowedActions: ['read'],
        recordScope: { type: 'filter', ids: [recordId] },
        targetRoles: ['sales'],
      }),
    ).toThrow(BadRequestException);
  });

  it('rejects write permission without a registered write action', () => {
    expect(() =>
      appShareMutationInput({
        sourceAppId,
        targetAppId,
        resourceType: 'materials',
        allowedActions: ['read', 'write'],
        recordScope: { type: 'ids', ids: [recordId] },
        targetRoles: ['sales'],
      }),
    ).toThrow(BadRequestException);
  });

  it('rejects unsupported catalog resources and write actions', () => {
    expect(() =>
      appShareMutationInput({
        sourceAppId,
        targetAppId,
        resourceType: 'inventory',
        allowedActions: ['read'],
        recordScope: { type: 'ids', ids: [recordId] },
        targetRoles: ['sales'],
      }),
    ).toThrow(BadRequestException);

    expect(() =>
      appShareMutationInput({
        sourceAppId,
        targetAppId,
        resourceType: 'materials',
        allowedActions: ['read', 'write'],
        writeActions: ['delete'],
        recordScope: { type: 'ids', ids: [recordId] },
        targetRoles: ['sales'],
      }),
    ).toThrow(BadRequestException);
  });

  it('validates expectedRevision for updates and revokes', () => {
    const body = {
      resourceType: 'materials',
      allowedActions: ['read'],
      recordScope: { type: 'ids', ids: [recordId] },
      targetRoles: ['sales'],
      expectedRevision: 2,
    };

    expect(appShareUpdateInput(body).expectedRevision).toBe(2);
    expect(appShareExpectedRevision(body)).toBe(2);
    expect(() => appShareExpectedRevision({ expectedRevision: 0 })).toThrow(
      BadRequestException,
    );
  });
});
