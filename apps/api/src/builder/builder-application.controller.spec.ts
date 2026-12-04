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
import type { TenantContext } from '../identity/identity.types';
import { REQUIRED_ROLES } from '../identity/roles.decorator';
import { TENANT_CONTEXT_REQUIRED } from '../identity/tenant-context.decorator';
import { BuilderApplicationController } from './builder-application.controller';
import { BuilderApplicationService } from './builder-application.service';

describe('BuilderApplicationController', () => {
  const context: TenantContext = {
    user: {
      id: '11111111-1111-4111-8111-111111111111',
      subject: 'keycloak-subject',
      email: 'designer@example.test',
      displayName: 'Designer',
      status: 'active',
    },
    membership: {
      id: '22222222-2222-4222-8222-222222222222',
      status: 'active',
      tenant: {
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        slug: 'tenant_alpha',
        name: 'Tenant Alpha',
        status: 'active',
      },
      roles: ['designer'],
    },
  };
  const body = {
    appKey: 'blank_request',
    name: 'Blank request',
    goal: 'Build manually',
    departmentRefs: ['operations'],
  };

  let createBlankDraft: jest.Mock;
  let createDraftVersion: jest.Mock;
  let listAccessibleApplications: jest.Mock;
  let idempotency: { claim: jest.Mock; complete: jest.Mock; fail: jest.Mock };
  let controller: BuilderApplicationController;

  beforeEach(() => {
    createBlankDraft = jest.fn().mockResolvedValue({
      appId: '33333333-3333-4333-8333-333333333333',
      appKey: body.appKey,
      name: body.name,
      status: 'draft',
      versionId: '44444444-4444-4444-8444-444444444444',
      version: 1,
      versionStatus: 'draft',
      lockVersion: 1,
    });
    listAccessibleApplications = jest.fn().mockResolvedValue([
      {
        appId: '33333333-3333-4333-8333-333333333333',
        appKey: 'blank_request',
        name: 'Blank request',
        appStatus: 'draft',
        schemaVersion: '1.0',
        version: 1,
        versionStatus: 'draft',
        lockVersion: 1,
        snapshotChecksum: 'a'.repeat(64),
        pinnedCatalogVersion: null,
      },
    ]);
    createDraftVersion = jest.fn().mockResolvedValue({
      appId: '33333333-3333-4333-8333-333333333333',
      versionId: '55555555-5555-4555-8555-555555555555',
      version: 2,
      status: 'draft',
      schemaVersion: '2.5',
      lockVersion: 1,
      snapshotChecksum: 'b'.repeat(64),
      pinnedCatalogVersion: '2026-11-demo-1',
      baseVersion: 1,
    });
    idempotency = {
      claim: jest.fn(),
      complete: jest.fn(),
      fail: jest.fn(),
    };
    controller = new BuilderApplicationController(
      {
        createBlankDraft,
        createDraftVersion,
        listAccessibleApplications,
      } as unknown as BuilderApplicationService,
      idempotency as never,
    );
  });

  it('lists applications returned for the verified tenant membership', async () => {
    await expect(controller.list(context)).resolves.toEqual([
      expect.objectContaining({
        appId: '33333333-3333-4333-8333-333333333333',
        schemaVersion: '1.0',
      }),
    ]);
    expect(listAccessibleApplications).toHaveBeenCalledWith(
      context.membership.tenant.id,
      context.membership.id,
    );
  });

  it('creates a draft using only the verified tenant context', async () => {
    await expect(controller.create(body, context)).resolves.toEqual({
      appId: '33333333-3333-4333-8333-333333333333',
      appKey: body.appKey,
      name: body.name,
      status: 'draft',
      version: 1,
      versionStatus: 'draft',
      lockVersion: 1,
    });
    expect(createBlankDraft).toHaveBeenCalledWith({
      tenantId: context.membership.tenant.id,
      createdByMembershipId: context.membership.id,
      ...body,
    });
  });

  it('rejects templates until a trusted server-side template is registered', async () => {
    await expect(
      controller.create({ ...body, templateKey: 'purchase_v1' }, context),
    ).rejects.toMatchObject({
      response: { error: { code: 'APP_TEMPLATE_NOT_AVAILABLE' } },
    });
    expect(createBlankDraft).not.toHaveBeenCalled();
  });

  it('creates a new draft version from the verified tenant context', async () => {
    idempotency.claim.mockResolvedValue({
      kind: 'claimed',
      requestHash: 'hash',
    });

    await expect(
      controller.createDraftVersion(
        '33333333-3333-4333-8333-333333333333',
        { baseVersion: 1 },
        context,
        'draft-v2',
      ),
    ).resolves.toEqual({
      appId: '33333333-3333-4333-8333-333333333333',
      version: 2,
      status: 'draft',
      schemaVersion: '2.5',
      lockVersion: 1,
      snapshotChecksum: 'b'.repeat(64),
      pinnedCatalogVersion: '2026-11-demo-1',
      baseVersion: 1,
    });
    expect(createDraftVersion).toHaveBeenCalledWith({
      tenantId: context.membership.tenant.id,
      applicationId: '33333333-3333-4333-8333-333333333333',
      baseVersion: 1,
      createdByMembershipId: context.membership.id,
    });
    expect(idempotency.complete).toHaveBeenCalledWith(
      expect.objectContaining({ idempotencyKey: 'draft-v2' }),
      { baseVersion: 1 },
      201,
      expect.objectContaining({ version: 2 }),
    );
  });

  it('does not cache a transient draft-version failure', async () => {
    idempotency.claim.mockResolvedValue({
      kind: 'claimed',
      requestHash: 'hash',
    });
    createDraftVersion.mockRejectedValueOnce(new Error('database unavailable'));

    await expect(
      controller.createDraftVersion(
        '33333333-3333-4333-8333-333333333333',
        { baseVersion: 1 },
        context,
        'draft-transient-1',
      ),
    ).rejects.toThrow('database unavailable');

    expect(idempotency.fail).not.toHaveBeenCalled();
  });

  it('requires designer or tenant administrator role and tenant context', () => {
    const createHandler = Object.getOwnPropertyDescriptor(
      BuilderApplicationController.prototype,
      'create',
    )?.value as object;

    expect(Reflect.getMetadata(REQUIRED_ROLES, createHandler)).toEqual([
      'designer',
      'tenant_admin',
    ]);
    expect(Reflect.getMetadata(TENANT_CONTEXT_REQUIRED, createHandler)).toBe(
      true,
    );
  });

  it('requires a verified tenant context when listing applications', () => {
    const listHandler = Object.getOwnPropertyDescriptor(
      BuilderApplicationController.prototype,
      'list',
    )?.value as object;

    expect(Reflect.getMetadata(TENANT_CONTEXT_REQUIRED, listHandler)).toBe(
      true,
    );
  });

  it('returns a structured bad request for an unavailable template', async () => {
    await expect(
      controller.create({ ...body, templateKey: 'purchase_v1' }, context),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
