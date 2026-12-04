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

import type { Pool } from 'pg';
import { PurchaseRequestWorkflowRepository } from './purchase-request-workflow.repository';

describe('PurchaseRequestWorkflowRepository', () => {
  it('lists only open tasks scoped to the tenant, app and membership', async () => {
    const pool = {
      query: jest.fn().mockResolvedValue({
        rows: [
          {
            task_id: 'task-1',
            purchase_request_id: 'request-1',
            business_record_id: 'record-1',
            request_status: 'submitted',
            request_version: 2,
            role_code: 'approver',
            assignee_membership_id: null,
            created_at: new Date('2026-11-28T10:00:00.000Z'),
            due_at: null,
          },
        ],
      }),
    };
    const repository = new PurchaseRequestWorkflowRepository(
      pool as unknown as Pool,
    );

    await expect(
      repository.listOpenPurchaseRequestTasks({
        tenantId: 'tenant-1',
        applicationId: 'app-1',
        membershipId: 'membership-1',
      }),
    ).resolves.toEqual({
      items: [
        expect.objectContaining({
          taskId: 'task-1',
          purchaseRequestId: 'request-1',
          roleCode: 'approver',
        }),
      ],
    });
    expect(pool.query).toHaveBeenCalledWith(
      expect.stringContaining('av.application_id = $2'),
      ['tenant-1', 'app-1', 'membership-1'],
    );
  });
});
