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
import type { AuditService } from '../audit/audit.service';
import { PurchaseRequestsRepository } from './purchase-requests.repository';

const requestRow = {
  id: '11111111-1111-4111-8111-111111111111',
  tenant_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  application_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  application_version_id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  business_record_id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  requester_membership_id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
  approver_membership_id: null,
  status: 'draft',
  rejection_reason: null,
  lock_version: 1,
  created_at: new Date(),
  updated_at: new Date(),
  submitted_at: null,
  decided_at: null,
};

describe('PurchaseRequestsRepository', () => {
  it('creates the request and lines in one transaction', async () => {
    const client = {
      query: jest
        .fn()
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({
          rows: [{ id: requestRow.application_version_id }],
        })
        .mockResolvedValueOnce({
          rows: [{ id: requestRow.business_record_id }],
        })
        .mockResolvedValueOnce({ rows: [requestRow] })
        .mockResolvedValueOnce({
          rows: [
            {
              id: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
              material_id: '22222222-2222-4222-8222-222222222222',
              quantity: 2,
            },
          ],
        })
        .mockResolvedValueOnce({ rows: [] }),
      release: jest.fn(),
    };
    const pool = { connect: jest.fn().mockResolvedValue(client) };
    const audit = { record: jest.fn().mockResolvedValue({}) };
    const repository = new PurchaseRequestsRepository(
      pool as unknown as Pool,
      audit as unknown as AuditService,
    );

    const result = await repository.create({
      tenantId: requestRow.tenant_id,
      applicationId: requestRow.application_id,
      requesterMembershipId: requestRow.requester_membership_id,
      body: {
        businessRecordId: requestRow.business_record_id,
        lines: [
          { materialId: '22222222-2222-4222-8222-222222222222', quantity: 2 },
        ],
      },
    });

    expect(result?.status).toBe('draft');
    expect(result?.lines).toHaveLength(1);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        resourceType: 'purchase_request',
        resourceId: requestRow.id,
      }),
      client,
    );
    expect(client.query).toHaveBeenNthCalledWith(1, 'BEGIN');
    expect(client.query).toHaveBeenLastCalledWith('COMMIT');
    expect(client.release).toHaveBeenCalled();
  });

  it('creates a business record when the request does not provide one', async () => {
    const generatedRecordId = '99999999-9999-4999-8999-999999999999';
    const client = {
      query: jest
        .fn()
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({
          rows: [{ id: requestRow.application_version_id }],
        })
        .mockResolvedValueOnce({ rows: [{ id: generatedRecordId }] })
        .mockResolvedValueOnce({
          rows: [{ ...requestRow, business_record_id: generatedRecordId }],
        })
        .mockResolvedValueOnce({
          rows: [
            {
              id: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
              material_id: '22222222-2222-4222-8222-222222222222',
              quantity: 2,
            },
          ],
        })
        .mockResolvedValueOnce({ rows: [] }),
      release: jest.fn(),
    };
    const pool = { connect: jest.fn().mockResolvedValue(client) };
    const audit = { record: jest.fn().mockResolvedValue({}) };
    const repository = new PurchaseRequestsRepository(
      pool as unknown as Pool,
      audit as unknown as AuditService,
    );

    const result = await repository.create({
      tenantId: requestRow.tenant_id,
      applicationId: requestRow.application_id,
      requesterMembershipId: requestRow.requester_membership_id,
      body: {
        lines: [
          { materialId: '22222222-2222-4222-8222-222222222222', quantity: 2 },
        ],
      },
    });

    expect(result?.businessRecordId).toBe(generatedRecordId);
    expect(client.query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO business_records'),
      expect.arrayContaining([
        requestRow.tenant_id,
        requestRow.application_id,
        requestRow.application_version_id,
        requestRow.requester_membership_id,
        JSON.stringify({ type: 'purchase_request' }),
      ]),
    );
    expect(client.query).toHaveBeenLastCalledWith('COMMIT');
  });

  it('lists requests with a scoped cursor and groups their lines', async () => {
    const first = {
      ...requestRow,
      id: '11111111-1111-4111-8111-111111111111',
      created_at_cursor: '2026-11-28T10:00:00.000000+00:00',
    };
    const second = {
      ...requestRow,
      id: '33333333-3333-4333-8333-333333333333',
      created_at_cursor: '2026-11-28T09:00:00.000000+00:00',
    };
    const pool = {
      query: jest
        .fn()
        .mockResolvedValueOnce({ rows: [first, second] })
        .mockResolvedValueOnce({
          rows: [
            {
              purchase_request_id: first.id,
              id: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
              material_id: '22222222-2222-4222-8222-222222222222',
              quantity: 2,
            },
          ],
        }),
    };
    const audit = { record: jest.fn() };
    const repository = new PurchaseRequestsRepository(
      pool as unknown as Pool,
      audit as unknown as AuditService,
    );

    const result = await repository.list({
      tenantId: requestRow.tenant_id,
      applicationId: requestRow.application_id,
      limit: 1,
      status: 'draft',
    });

    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.lines).toHaveLength(1);
    expect(result.nextCursor).toEqual(expect.any(String));
    expect(pool.query).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('AND application_id = $2'),
      expect.arrayContaining([requestRow.tenant_id, requestRow.application_id]),
    );
  });

  it('casts $4::varchar consistently in transitionIfVersionMatches', async () => {
    const submittedRow = {
      ...requestRow,
      status: 'submitted',
      lock_version: 2,
      submitted_at: new Date(),
    };
    const client = {
      query: jest
        .fn()
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [submittedRow] })
        .mockResolvedValueOnce({
          rows: [
            {
              id: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
              material_id: '22222222-2222-4222-8222-222222222222',
              quantity: 2,
            },
          ],
        })
        .mockResolvedValueOnce({ rows: [] }),
      release: jest.fn(),
    };
    const pool = { connect: jest.fn().mockResolvedValue(client) };
    const audit = { record: jest.fn().mockResolvedValue({}) };
    const repository = new PurchaseRequestsRepository(
      pool as unknown as Pool,
      audit as unknown as AuditService,
    );

    const result = await repository.transitionIfVersionMatches({
      tenantId: requestRow.tenant_id,
      applicationId: requestRow.application_id,
      purchaseRequestId: requestRow.id,
      expectedVersion: 1,
      fromStatus: 'draft',
      toStatus: 'submitted',
      actorMembershipId: requestRow.requester_membership_id,
    });

    expect(result?.status).toBe('submitted');
    expect(client.query).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('SET status = $4::varchar'),
      expect.any(Array),
    );
    expect(client.query).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("WHEN $4::varchar = 'submitted'"),
      expect.any(Array),
    );
    expect(client.query).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("WHEN $4::varchar IN ('approved', 'rejected')"),
      expect.any(Array),
    );
    expect(client.query).toHaveBeenLastCalledWith('COMMIT');
    expect(client.release).toHaveBeenCalled();
  });
});
