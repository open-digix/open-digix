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

import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { AuditService } from '../audit/audit.service';
import {
  AuditAction,
  AuditResult,
} from '../audit/constants/audit-policy.constants';

const INSERT_APPLICATION_ACL_QUERY = `
  WITH inserted_roles AS (
    INSERT INTO application_roles (
      tenant_id,
      application_id,
      code,
      name,
      description,
      is_system
    )
    VALUES
      ($1, $2, 'designer', 'Designer', 'Can edit the application draft.', true),
      ($1, $2, 'publisher', 'Publisher', 'Can publish the application.', true)
    RETURNING id, code
  )
  INSERT INTO application_role_permissions (
    tenant_id,
    application_id,
    role_id,
    permission
  )
  SELECT $1, $2, inserted_roles.id, permissions.permission
  FROM inserted_roles
  JOIN (
    VALUES
      ('designer', 'app.draft.read'),
      ('designer', 'app.draft.write'),
      ('designer', 'app.draft.validate'),
      ('designer', 'app.source.write'),
      ('publisher', 'app.draft.read'),
      ('publisher', 'app.draft.validate'),
      ('publisher', 'app.publish'),
      ('publisher', 'share.manage')
  ) AS permissions(role_code, permission)
    ON permissions.role_code = inserted_roles.code
`;

const ASSIGN_DESIGNER_QUERY = `
  INSERT INTO app_membership_roles (
    tenant_id,
    application_id,
    membership_id,
    role_id,
    assigned_by_membership_id
  )
  SELECT $1, $2, $3, id, $3
  FROM application_roles
  WHERE tenant_id = $1
    AND application_id = $2
    AND code = 'designer'
  RETURNING role_id
`;

const ASSIGN_TENANT_ADMIN_PUBLISHERS_QUERY = `
  INSERT INTO app_membership_roles (
    tenant_id,
    application_id,
    membership_id,
    role_id,
    assigned_by_membership_id
  )
  SELECT
    $1,
    $2,
    m.id,
    ar.id,
    $3
  FROM tenant_memberships m
  JOIN membership_roles mr
    ON mr.tenant_id = m.tenant_id
   AND mr.membership_id = m.id
  JOIN tenant_roles r
    ON r.tenant_id = mr.tenant_id
   AND r.id = mr.role_id
   AND r.code = 'tenant_admin'
  JOIN application_roles ar
    ON ar.tenant_id = $1
   AND ar.application_id = $2
   AND ar.code = 'publisher'
  WHERE m.tenant_id = $1
    AND m.status = 'active'
  ON CONFLICT DO NOTHING
`;

export interface InitializeApplicationAclInput {
  readonly tenantId: string;
  readonly applicationId: string;
  readonly creatorMembershipId: string;
}

@Injectable()
export class ApplicationAclBootstrapService {
  constructor(private readonly audit: AuditService) {}

  async initialize(
    client: PoolClient,
    input: InitializeApplicationAclInput,
  ): Promise<void> {
    await this.audit.record(
      {
        tenantId: input.tenantId,
        actorMembershipId: input.creatorMembershipId,
        action: AuditAction.APP_CREATED,
        resourceType: 'application',
        resourceId: input.applicationId,
        result: AuditResult.SUCCESS,
        metadata: {
          appId: input.applicationId,
          source: 'application_creation',
        },
      },
      client,
    );

    await client.query(INSERT_APPLICATION_ACL_QUERY, [
      input.tenantId,
      input.applicationId,
    ]);

    const assignment = await client.query(ASSIGN_DESIGNER_QUERY, [
      input.tenantId,
      input.applicationId,
      input.creatorMembershipId,
    ]);

    if (assignment.rowCount !== 1) {
      throw new Error('Database did not assign the application designer role');
    }

    await client.query(ASSIGN_TENANT_ADMIN_PUBLISHERS_QUERY, [
      input.tenantId,
      input.applicationId,
      input.creatorMembershipId,
    ]);

    await this.audit.record(
      {
        tenantId: input.tenantId,
        actorMembershipId: input.creatorMembershipId,
        action: AuditAction.ROLE_ASSIGNED,
        resourceType: 'app_membership_role',
        resourceId: input.creatorMembershipId,
        result: AuditResult.SUCCESS,
        metadata: {
          targetMembershipId: input.creatorMembershipId,
          roleCode: 'designer',
          scope: input.applicationId,
        },
      },
      client,
    );
  }
}
