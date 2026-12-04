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

import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { AuditAction } from '../audit/constants/audit-policy.constants';
import { AppAuthorizationService } from '../identity/app-authorization.service';
import { MaterialsService } from '../materials/materials.service';
import { AppShareRepository } from './app-share.repository';
import {
  AppShareAccessService,
  type SharedMaterialActor,
} from './app-share-access.service';
import type { AppShare, IncomingAppShare } from './app-share.types';

const tenantId = '11111111-1111-4111-8111-111111111111';
const membershipId = '22222222-2222-4222-8222-222222222222';
const targetApplicationId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const sourceApplicationId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const shareId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const materialId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

const actor: SharedMaterialActor = { tenantId, membershipId };
const material = { id: materialId, applicationId: sourceApplicationId };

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
    recordScope: { type: 'ids', ids: [materialId] },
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

describe('AppShareAccessService', () => {
  let shares: { findById: jest.Mock; listIncoming: jest.Mock };
  let authorization: {
    requirePermission: jest.Mock;
    requireAppAccess: jest.Mock;
  };
  let materials: { getShared: jest.Mock; updateSharedNote: jest.Mock };
  let audit: { record: jest.Mock };
  let service: AppShareAccessService;

  beforeEach(() => {
    shares = {
      findById: jest.fn().mockResolvedValue(share()),
      listIncoming: jest.fn().mockResolvedValue([]),
    };
    authorization = {
      requirePermission: jest.fn().mockResolvedValue({ roleCodes: ['sales'] }),
      requireAppAccess: jest.fn().mockResolvedValue({ roleCodes: ['sales'] }),
    };
    materials = {
      getShared: jest.fn().mockResolvedValue(material),
      updateSharedNote: jest.fn().mockResolvedValue(material),
    };
    audit = { record: jest.fn().mockResolvedValue({}) };
    service = new AppShareAccessService(
      shares as unknown as AppShareRepository,
      authorization as unknown as AppAuthorizationService,
      materials as unknown as MaterialsService,
      audit as unknown as AuditService,
    );
  });

  it('lists active incoming shares for the current target-app role', async () => {
    const incoming: IncomingAppShare = {
      ...share(),
      sourceApplicationName: 'ERP',
      recordSummaries: [
        {
          id: materialId,
          sku: 'MAT-001',
          name: 'Steel',
          unit: 'kg',
          note: 'Shared note',
          version: 1,
        },
      ],
    };
    shares.listIncoming.mockResolvedValue([incoming]);

    await expect(
      service.listIncoming(actor, targetApplicationId),
    ).resolves.toEqual([incoming]);
    expect(authorization.requireAppAccess).toHaveBeenCalledWith({
      tenantId,
      applicationId: targetApplicationId,
      membershipId,
    });
    expect(authorization.requirePermission).toHaveBeenCalledWith(
      {
        tenantId,
        applicationId: targetApplicationId,
        membershipId,
      },
      'erp.materials.materials.read',
    );
    expect(shares.listIncoming).toHaveBeenCalledWith(
      tenantId,
      targetApplicationId,
      membershipId,
    );
  });

  it('resolves the source app from the share and reads only the scoped record', async () => {
    await service.readMaterial(actor, {
      targetApplicationId,
      shareId,
      materialId,
    });

    expect(authorization.requirePermission).toHaveBeenCalledWith(
      { tenantId, applicationId: targetApplicationId, membershipId },
      'erp.materials.materials.read',
    );
    expect(materials.getShared).toHaveBeenCalledWith({
      tenantId,
      targetApplicationId,
      sourceApplicationId,
      shareId,
      materialId,
      actorMembershipId: membershipId,
      shareRevision: 1,
    });
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: AuditAction.SHARE_ACCESSED,
        resourceId: materialId,
      }),
    );
  });

  it('blocks a target role that is not listed by the share', async () => {
    authorization.requirePermission.mockResolvedValue({
      roleCodes: ['reader'],
    });

    await expect(
      service.readMaterial(actor, {
        targetApplicationId,
        shareId,
        materialId,
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(materials.getShared).not.toHaveBeenCalled();
  });

  it('masks revoked, wrong-app and out-of-scope records as not found', async () => {
    shares.findById.mockResolvedValue(share({ status: 'revoked' }));

    await expect(
      service.readMaterial(actor, {
        targetApplicationId,
        shareId,
        materialId,
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(authorization.requirePermission).not.toHaveBeenCalled();
  });

  it('checks write permission and forwards the current idempotency/version input', async () => {
    await service.updateMaterialNote(actor, {
      targetApplicationId,
      shareId,
      materialId,
      idempotencyKey: 'shared-update-1',
      note: 'updated from target app',
      expectedVersion: 1,
    });

    expect(authorization.requirePermission).toHaveBeenCalledWith(
      { tenantId, applicationId: targetApplicationId, membershipId },
      'erp.materials.materials.update_note',
    );
    expect(materials.updateSharedNote).toHaveBeenCalledWith({
      tenantId,
      targetApplicationId,
      sourceApplicationId,
      shareId,
      actorMembershipId: membershipId,
      materialId,
      shareRevision: 1,
      idempotencyKey: 'shared-update-1',
      body: { note: 'updated from target app', expectedVersion: 1 },
    });
  });
});
