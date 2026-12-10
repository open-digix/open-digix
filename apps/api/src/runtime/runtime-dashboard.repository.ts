/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { Inject, Injectable } from '@nestjs/common';
import type { Pool } from 'pg';
import { DATABASE_POOL } from '../database/database.module';

export interface RuntimeMetricScope {
  readonly tenantId: string;
  readonly applicationId: string;
  readonly membershipId: string;
}

interface MetricQuery {
  readonly text: string;
  readonly needsMembership: boolean;
}

@Injectable()
export class RuntimeDashboardRepository {
  constructor(@Inject(DATABASE_POOL) private readonly pool: Pool) {}

  async count(
    scope: RuntimeMetricScope,
    featureId: string,
    resource: string,
  ): Promise<number | undefined> {
    const query = metricQuery(featureId, resource);
    if (!query) return undefined;

    const parameters = [scope.tenantId, scope.applicationId];
    if (query.needsMembership) parameters.push(scope.membershipId);
    const result = await this.pool.query<{ count: string }>(
      query.text,
      parameters,
    );
    return Number(result.rows[0]?.count ?? 0);
  }
}

function metricQuery(
  featureId: string,
  resource: string,
): MetricQuery | undefined {
  const key = `${featureId}:${resource}`;
  switch (key) {
    case 'erp.materials:materials':
      return {
        text: `
        SELECT COUNT(*)::text AS count
        FROM materials
        WHERE tenant_id = $1 AND application_id = $2
      `,
        needsMembership: false,
      };
    case 'erp.purchase_requests:requests':
      return {
        text: `
        SELECT COUNT(*)::text AS count
        FROM purchase_requests
        WHERE tenant_id = $1 AND application_id = $2
      `,
        needsMembership: false,
      };
    case 'erp.purchase_requests:workflow_tasks':
      return {
        text: `
        SELECT COUNT(*)::text AS count
        FROM workflow_tasks wt
        JOIN workflow_instances wi
          ON wi.tenant_id = wt.tenant_id
         AND wi.id = wt.workflow_instance_id
        JOIN application_versions av
          ON av.tenant_id = wi.tenant_id
         AND av.id = wi.application_version_id
        WHERE wt.tenant_id = $1
          AND av.application_id = $2
          AND wt.status IN ('open', 'claimed')
          AND (
            wt.assignee_membership_id = $3
            OR (wt.assignee_membership_id IS NULL AND wt.role_code = 'approver')
          )
      `,
        needsMembership: true,
      };
    case 'crm.customers:customers':
      return {
        text: `
        SELECT COUNT(*)::text AS count
        FROM customers
        WHERE tenant_id = $1 AND application_id = $2
      `,
        needsMembership: false,
      };
    case 'crm.customers:contacts':
      return {
        text: `
        SELECT COUNT(*)::text AS count
        FROM contacts
        WHERE tenant_id = $1 AND application_id = $2
      `,
        needsMembership: false,
      };
    case 'crm.opportunities:opportunities':
      return {
        text: `
        SELECT COUNT(*)::text AS count
        FROM opportunities
        WHERE tenant_id = $1
          AND application_id = $2
          AND (
            created_by_membership_id = $3
            OR assignee_membership_id = $3
          )
      `,
        needsMembership: true,
      };
    default:
      return undefined;
  }
}
