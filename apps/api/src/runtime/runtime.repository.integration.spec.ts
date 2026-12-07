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

import { randomUUID } from 'node:crypto';
import { ForbiddenException } from '@nestjs/common';
import { Pool } from 'pg';
import { CatalogService } from '../catalog/catalog.service';
import { getDatabaseConfig } from '../database/database.config';
import { migrateDatabase } from '../database/migration-runner';
import { AppAuthorizationRepository } from '../identity/app-authorization.repository';
import { AppAuthorizationService } from '../identity/app-authorization.service';
import { RuntimeDashboardRepository } from './runtime-dashboard.repository';
import { RuntimeRepository } from './runtime.repository';
import { RuntimeService } from './runtime.service';

const integration = process.env.RUNTIME_TEST_DB ? describe : describe.skip;

integration(
  'Runtime app list PostgreSQL integration (isolated database)',
  () => {
    let pool: Pool;
    let service: RuntimeService;
    let authorization: AppAuthorizationService;
    const tenantId = randomUUID();
    const otherTenantId = randomUUID();
    const userId = randomUUID();
    const membershipId = randomUUID();
    const otherMembershipId = randomUUID();
    const otherTenantAppId = randomUUID();
    const otherRoleId = randomUUID();
    const appId = randomUUID();
    const noPermissionAppId = randomUUID();
    const attendanceAppId = randomUUID();
    const readerUserId = randomUUID();
    const readerMembershipId = randomUUID();
    const unauthorizedUserId = randomUUID();
    const unauthorizedMembershipId = randomUUID();
    const readerRoleId = randomUUID();
    const unauthorizedRoleId = randomUUID();
    const roleId = randomUUID();
    const noPermissionRoleId = randomUUID();

    function publishedDefinition(id: string, name: string) {
      return {
        schemaVersion: '2.5',
        appId: id,
        version: 1,
        name,
        features: [{ id: 'erp.materials', version: 1 }],
        pages: [
          {
            id: 'materials',
            label: 'Materials',
            path: '/materials',
            layout: 'single',
            components: [
              {
                id: 'materials-table',
                type: 'table',
                featureId: 'erp.materials',
                resource: 'materials',
                zone: 'main',
              },
            ],
          },
        ],
      };
    }

    beforeAll(async () => {
      pool = new Pool({
        ...getDatabaseConfig(),
        database: process.env.RUNTIME_TEST_DB,
      });
      await migrateDatabase(pool);
      authorization = new AppAuthorizationService(
        new AppAuthorizationRepository(pool),
      );
      service = new RuntimeService(
        new RuntimeRepository(pool),
        new RuntimeDashboardRepository(pool),
        authorization,
        new CatalogService(),
      );
      const catalogVersion = new CatalogService().getFeatures().catalogVersion;

      await pool.query(
        'INSERT INTO tenants (id, slug, name) VALUES ($1, $2, $3), ($4, $5, $6)',
        [
          tenantId,
          'runtime-' + tenantId,
          'Runtime tenant',
          otherTenantId,
          'runtime-' + otherTenantId,
          'Other tenant',
        ],
      );
      await pool.query(
        "INSERT INTO identity_users (id, identity_issuer, identity_subject) VALUES ($1, 'https://verification.invalid', $2)",
        [userId, 'runtime-' + userId],
      );
      await pool.query(
        'INSERT INTO tenant_memberships (id, tenant_id, user_id) VALUES ($1, $2, $3)',
        [membershipId, tenantId, userId],
      );
      for (const [id, memberId] of [
        [readerUserId, readerMembershipId],
        [unauthorizedUserId, unauthorizedMembershipId],
      ]) {
        await pool.query(
          "INSERT INTO identity_users (id, identity_issuer, identity_subject) VALUES ($1, 'https://verification.invalid', $2)",
          [id, 'runtime-' + id],
        );
        await pool.query(
          'INSERT INTO tenant_memberships (id, tenant_id, user_id) VALUES ($1, $2, $3)',
          [memberId, tenantId, id],
        );
      }
      await pool.query(
        "INSERT INTO applications (id, tenant_id, app_key, name, status) VALUES ($1, $3, 'runtime_main', 'Runtime main', 'active'), ($2, $3, 'runtime_no_permission', 'No permission', 'active')",
        [appId, noPermissionAppId, tenantId],
      );
      await pool.query(
        "INSERT INTO applications (id, tenant_id, app_key, name, status) VALUES ($1, $2, 'runtime_attendance', 'Attendance', 'active')",
        [attendanceAppId, tenantId],
      );
      await pool.query(
        'INSERT INTO tenant_memberships (id, tenant_id, user_id) VALUES ($1, $2, $3)',
        [otherMembershipId, otherTenantId, userId],
      );
      await pool.query(
        "INSERT INTO applications (id, tenant_id, app_key, name, status) VALUES ($1, $2, 'runtime_other', 'Other tenant app', 'active')",
        [otherTenantAppId, otherTenantId],
      );
      for (const [id, name] of [
        [appId, 'Published app'],
        [noPermissionAppId, 'No permission app'],
      ]) {
        await pool.query(
          "INSERT INTO application_versions (id, tenant_id, application_id, version, schema_version, status, definition, definition_checksum, pinned_catalog_version, created_by_membership_id) VALUES ($1, $2, $3, 1, '2.5', 'published', $4::jsonb, $5, $6, $7)",
          [
            randomUUID(),
            tenantId,
            id,
            JSON.stringify(publishedDefinition(id, name)),
            'a'.repeat(64),
            catalogVersion,
            membershipId,
          ],
        );
      }
      await pool.query(
        "INSERT INTO application_versions (id, tenant_id, application_id, version, schema_version, status, definition, definition_checksum, pinned_catalog_version, created_by_membership_id) VALUES ($1, $2, $3, 1, '2.5', 'published', $4::jsonb, $5, $6, $7)",
        [
          randomUUID(),
          tenantId,
          attendanceAppId,
          JSON.stringify({
            ...publishedDefinition(attendanceAppId, 'Attendance'),
            features: [{ id: 'hr.attendance', version: 1 }],
            pages: [],
          }),
          'd'.repeat(64),
          catalogVersion,
          membershipId,
        ],
      );
      await pool.query(
        "INSERT INTO application_roles (id, tenant_id, application_id, code, name) VALUES ($1, $3, $4, 'period_reader', 'Period reader'), ($2, $3, $4, 'no_access', 'No access')",
        [readerRoleId, unauthorizedRoleId, tenantId, attendanceAppId],
      );
      await pool.query(
        "INSERT INTO application_role_permissions (tenant_id, application_id, role_id, permission) VALUES ($1, $2, $3, 'hr.attendance.periods.read')",
        [tenantId, attendanceAppId, readerRoleId],
      );
      await pool.query(
        'INSERT INTO app_membership_roles (tenant_id, application_id, membership_id, role_id) VALUES ($1, $2, $3, $4), ($1, $2, $5, $6)',
        [
          tenantId,
          attendanceAppId,
          readerMembershipId,
          readerRoleId,
          unauthorizedMembershipId,
          unauthorizedRoleId,
        ],
      );
      await pool.query(
        "INSERT INTO application_versions (id, tenant_id, application_id, version, schema_version, status, definition, definition_checksum, pinned_catalog_version, created_by_membership_id) VALUES ($1, $2, $3, 1, '2.5', 'published', $4::jsonb, $5, $6, $7)",
        [
          randomUUID(),
          otherTenantId,
          otherTenantAppId,
          JSON.stringify(
            publishedDefinition(otherTenantAppId, 'Other tenant published app'),
          ),
          'c'.repeat(64),
          catalogVersion,
          otherMembershipId,
        ],
      );
      await pool.query(
        "INSERT INTO application_versions (id, tenant_id, application_id, version, schema_version, status, definition, definition_checksum, created_by_membership_id) VALUES ($1, $2, $3, 2, '2.5', 'draft', '{}'::jsonb, $4, $5)",
        [randomUUID(), tenantId, appId, 'b'.repeat(64), membershipId],
      );
      await pool.query(
        "INSERT INTO application_roles (id, tenant_id, application_id, code, name) VALUES ($1, $3, $4, 'employee', 'Employee'), ($2, $3, $5, 'employee', 'Employee')",
        [roleId, noPermissionRoleId, tenantId, appId, noPermissionAppId],
      );
      await pool.query(
        "INSERT INTO application_roles (id, tenant_id, application_id, code, name) VALUES ($1, $2, $3, 'employee', 'Employee')",
        [otherRoleId, otherTenantId, otherTenantAppId],
      );
      await pool.query(
        "INSERT INTO application_role_permissions (tenant_id, application_id, role_id, permission) VALUES ($1, $2, $3, 'erp.materials.materials.read')",
        [otherTenantId, otherTenantAppId, otherRoleId],
      );
      await pool.query(
        "INSERT INTO application_role_permissions (tenant_id, application_id, role_id, permission) VALUES ($1, $2, $3, 'erp.materials.materials.read')",
        [tenantId, appId, roleId],
      );
      await pool.query(
        'INSERT INTO app_membership_roles (tenant_id, application_id, membership_id, role_id) VALUES ($1, $2, $4, $5), ($1, $3, $4, $6)',
        [
          tenantId,
          appId,
          noPermissionAppId,
          membershipId,
          roleId,
          noPermissionRoleId,
        ],
      );
      await pool.query(
        'INSERT INTO app_membership_roles (tenant_id, application_id, membership_id, role_id) VALUES ($1, $2, $3, $4)',
        [otherTenantId, otherTenantAppId, otherMembershipId, otherRoleId],
      );
    });

    afterAll(async () => {
      await pool?.end();
    });

    it('lists only a runnable published version, ignoring drafts and other apps', async () => {
      await expect(
        service.listRuntimeApplications(tenantId, membershipId),
      ).resolves.toEqual([
        expect.objectContaining({ appId, version: 1, name: 'Published app' }),
      ]);
      await expect(
        service.getPublishedRuntime(tenantId, membershipId, appId),
      ).resolves.toMatchObject({ appId, version: 1 });
      await expect(
        service.getPublishedRuntime(tenantId, membershipId, noPermissionAppId),
      ).resolves.toMatchObject({ pages: [] });
      await expect(
        service.listRuntimeApplications(otherTenantId, otherMembershipId),
      ).resolves.toEqual([
        expect.objectContaining({ appId: otherTenantAppId, version: 1 }),
      ]);
      await expect(
        service.listRuntimeApplications(otherTenantId, membershipId),
      ).resolves.toEqual([]);
    });

    it('lists a published attendance app for a period-only reader, not for an unauthorized member', async () => {
      await expect(
        service.listRuntimeApplications(tenantId, readerMembershipId),
      ).resolves.toEqual([
        expect.objectContaining({
          appId: attendanceAppId,
          name: 'Attendance',
        }),
      ]);
      await expect(
        service.getPublishedRuntime(
          tenantId,
          readerMembershipId,
          attendanceAppId,
        ),
      ).resolves.toMatchObject({
        pages: [],
        effectivePermissions: ['hr.attendance.periods.read'],
      });
      await expect(
        authorization.requirePermission(
          {
            tenantId,
            applicationId: attendanceAppId,
            membershipId: readerMembershipId,
          },
          'hr.attendance.periods.read',
        ),
      ).resolves.toMatchObject({
        permissions: ['hr.attendance.periods.read'],
      });
      await expect(
        service.listRuntimeApplications(tenantId, unauthorizedMembershipId),
      ).resolves.toEqual([]);
      await expect(
        service.getPublishedRuntime(
          tenantId,
          unauthorizedMembershipId,
          attendanceAppId,
        ),
      ).resolves.toMatchObject({ pages: [], effectivePermissions: [] });
      await expect(
        authorization.requirePermission(
          {
            tenantId,
            applicationId: attendanceAppId,
            membershipId: unauthorizedMembershipId,
          },
          'hr.attendance.periods.read',
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('rechecks role and membership status on each request', async () => {
      await pool.query(
        'DELETE FROM app_membership_roles WHERE tenant_id = $1 AND application_id = $2 AND membership_id = $3',
        [tenantId, appId, membershipId],
      );
      await expect(
        service.listRuntimeApplications(tenantId, membershipId),
      ).resolves.toEqual([]);
      await expect(
        service.getPublishedRuntime(tenantId, membershipId, appId),
      ).rejects.toBeInstanceOf(ForbiddenException);

      await pool.query(
        'INSERT INTO app_membership_roles (tenant_id, application_id, membership_id, role_id) VALUES ($1, $2, $3, $4)',
        [tenantId, appId, membershipId, roleId],
      );
      await pool.query(
        "UPDATE tenant_memberships SET status = 'suspended' WHERE id = $1",
        [membershipId],
      );
      await expect(
        service.listRuntimeApplications(tenantId, membershipId),
      ).resolves.toEqual([]);
    });
  },
);
