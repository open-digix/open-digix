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

import { ConflictException, ForbiddenException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { AuditAction } from '../audit/constants/audit-policy.constants';
import { AppAuthorizationService } from '../identity/app-authorization.service';
import { AppShareRepository } from './app-share.repository';
import { AppShareService, type AppShareActor } from './app-share.service';
import type { AppShare, AppShareMutationInput } from './app-share.types';

const tenantId = '11111111-1111-4111-8111-111111111111';
const membershipId = '22222222-2222-4222-8222-222222222222';
const sourceApplicationId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const targetApplicationId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const shareId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const recordId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

const actor: AppShareActor = {
  tenantId,
  membershipId,
  tenantRoles: ['publisher'],
};

const input: AppShareMutationInput = {
  sourceApplicationId,
  targetApplicationId,
  resourceType: 'materials',
  allowedActions: ['read', 'write'],
  writeActions: ['update_note'],
  recordIds: [recordId],
  targetRoles: ['sales'],
};

function share(overrides: Partial<AppShare> = {}): AppShare {
  const now = new Date();
  return {
    id: shareId,
    tenantId,
    sourceApplicationId,
    targetApplicationId,
    resourceType: 'materials',
    allowedActions: ['read', 'write'],
    writeActions: ['update_note'],
    recordScope: { type: 'ids', ids: [recordId] },
    targetRoles: ['sales'],
    status: 'active',
    revision: 1,
    createdByMembershipId: membershipId,
    approvedByMembershipId: membershipId,
    createdAt: now,
    updatedAt: now,
    revokedAt: null,
    ...overrides,
  };
}

describe('AppShareService', () => {
  let repository: {
    transaction: jest.Mock;
    create: jest.Mock;
    list: jest.Mock;
    findById: jest.Mock;
    update: jest.Mock;
    revoke: jest.Mock;
  };
  let authorization: {
    requirePermission: jest.Mock;
    requireApplication: jest.Mock;
  };
  let audit: { record: jest.Mock };
  let service: AppShareService;

  beforeEach(() => {
    repository = {
      transaction: jest.fn((operation: (client: unknown) => unknown) =>
        Promise.resolve(operation({})),
      ),
      create: jest.fn().mockResolvedValue(share()),
      list: jest.fn().mockResolvedValue([share()]),
      findById: jest.fn().mockResolvedValue(share()),
      update: jest.fn().mockResolvedValue(share({ revision: 2 })),
      revoke: jest
        .fn()
        .mockResolvedValue(
          share({ status: 'revoked', revision: 2, revokedAt: new Date() }),
        ),
    };
    authorization = {
      requirePermission: jest.fn().mockResolvedValue({
        roleCodes: ['publisher'],
      }),
      requireApplication: jest.fn().mockResolvedValue({
        id: targetApplicationId,
        status: 'active',
      }),
    };
    audit = { record: jest.fn().mockResolvedValue({}) };
    service = new AppShareService(
      repository as unknown as AppShareRepository,
      authorization as unknown as AppAuthorizationService,
      audit as unknown as AuditService,
    );
  });

  it('requires publisher or tenant admin approval', async () => {
    authorization.requirePermission.mockResolvedValue({ roleCodes: [] });
    await expect(
      service.create({ ...actor, tenantRoles: ['employee'] }, input),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(authorization.requirePermission).toHaveBeenCalledWith(
      {
        tenantId,
        applicationId: sourceApplicationId,
        membershipId,
      },
      'share.manage',
    );
  });

  it('authorizes the source app and verifies the target app before creating', async () => {
    await service.create(actor, input);

    expect(authorization.requirePermission).toHaveBeenCalledWith(
      {
        tenantId,
        applicationId: sourceApplicationId,
        membershipId,
      },
      'share.manage',
    );
    expect(authorization.requireApplication).toHaveBeenCalledWith(
      tenantId,
      targetApplicationId,
    );
    expect(repository.create).toHaveBeenCalled();
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: AuditAction.SHARE_CREATED,
        resourceId: shareId,
      }),
      expect.anything(),
    );
  });

  it('rejects a self-share before touching authorization or the database', async () => {
    await expect(
      service.create(actor, {
        ...input,
        targetApplicationId: sourceApplicationId,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(authorization.requirePermission).not.toHaveBeenCalled();
    expect(repository.create).not.toHaveBeenCalled();
  });

  it('updates and revokes only after loading the tenant-scoped share', async () => {
    await service.update(actor, shareId, {
      resourceType: 'materials',
      allowedActions: ['read'],
      writeActions: [],
      recordIds: [recordId],
      targetRoles: ['sales'],
      expectedRevision: 1,
    });
    await service.revoke(actor, shareId, 2);

    expect(repository.findById).toHaveBeenCalledWith(tenantId, shareId);
    expect(repository.update).toHaveBeenCalled();
    expect(repository.revoke).toHaveBeenCalledWith({}, tenantId, shareId, 2);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: AuditAction.SHARE_REVOKED }),
      expect.anything(),
    );
  });
});
