/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { AiConversationRepository } from './ai-conversation.repository';

describe('AiConversationRepository', () => {
  it('recovers a linked action proposal when the conversation has no messages', async () => {
    const pool = { query: jest.fn() };
    pool.query
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [
          {
            id: 'conversation-1',
            application_id: 'application-1',
            title: 'Tạo nhân viên mới',
            created_at: '2026-12-09T04:58:44.000Z',
            updated_at: '2026-12-09T04:58:54.000Z',
          },
        ],
      })
      .mockResolvedValueOnce({ rowCount: 0, rows: [] })
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [
          {
            id: 'proposal-1',
            status: 'cancelled',
            result_record_id: null,
            result_version: null,
            error_code: null,
            error_message: null,
            rejection_reason: null,
            approver_membership_id: null,
            approved_at: null,
            executed_at: null,
            updated_at: '2026-12-09T04:58:54.000Z',
          },
        ],
      })
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [
          {
            id: 'proposal-1',
            tenant_id: 'tenant-1',
            application_id: 'application-1',
            membership_id: 'membership-1',
            conversation_id: 'conversation-1',
            tool: 'employees.create',
            domain: 'employees',
            operation: 'create',
            target_id: null,
            payload: { employeeCode: 'NV001', fullName: 'Nguyễn Văn A' },
            batch_items: null,
            before_snapshot: null,
            expected_version: null,
            proposal_checksum: 'checksum',
            idempotency_key: 'key',
            status: 'cancelled',
            approver_membership_id: null,
            approved_at: null,
            rejection_reason: null,
            result_record_id: null,
            result_version: null,
            error_code: null,
            error_message: null,
            expires_at: '2026-12-09T05:13:46.000Z',
            created_at: '2026-12-09T04:58:46.000Z',
            updated_at: '2026-12-09T04:58:54.000Z',
            executed_at: null,
          },
        ],
      });

    const detail = await new AiConversationRepository(pool as never).get(
      'tenant-1',
      'application-1',
      'membership-1',
      'conversation-1',
    );

    expect(detail?.messages).toHaveLength(2);
    expect(detail?.messages[0]).toMatchObject({
      role: 'user',
      content: 'Tạo nhân viên mới',
    });
    expect(detail?.messages[1].response).toMatchObject({
      status: 'action_proposal',
      proposal: { id: 'proposal-1', status: 'cancelled' },
    });
  });
});
