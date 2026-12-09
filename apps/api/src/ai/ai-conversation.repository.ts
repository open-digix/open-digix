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
import type {
  AiConversationDetail,
  AiConversationMessage,
  AiConversationSummary,
} from './ai-api.contract';
import {
  toAiActionProposalView,
  type AiActionProposal,
} from './ai-action-proposal.repository';

export type {
  AiConversationDetail,
  AiConversationMessage,
  AiConversationSummary,
} from './ai-api.contract';

type SummaryRow = {
  id: string;
  application_id: string;
  title: string;
  created_at: Date | string;
  updated_at: Date | string;
};

type ProposalStateRow = {
  id: string;
  status: string;
  result_record_id: string | null;
  result_version: number | null;
  error_code: string | null;
  error_message: string | null;
  rejection_reason: string | null;
  approver_membership_id: string | null;
  approved_at: Date | string | null;
  executed_at: Date | string | null;
  updated_at: Date | string;
};

type ProposalRecoveryRow = ProposalStateRow & {
  tenant_id: string;
  application_id: string;
  membership_id: string;
  conversation_id: string | null;
  tool: string;
  domain: string;
  operation: string;
  target_id: string | null;
  payload: Record<string, unknown>;
  batch_items: AiActionProposal['batchItems'];
  before_snapshot: Record<string, unknown> | null;
  expected_version: number | null;
  proposal_checksum: string;
  idempotency_key: string;
  expires_at: Date | string;
  created_at: Date | string;
  executed_at: Date | string | null;
};

function proposalForRecovery(row: ProposalRecoveryRow): AiActionProposal {
  const iso = (value: Date | string) => new Date(value).toISOString();
  return {
    id: row.id,
    tenantId: row.tenant_id,
    applicationId: row.application_id,
    membershipId: row.membership_id,
    conversationId: row.conversation_id,
    tool: row.tool as AiActionProposal['tool'],
    domain: row.domain,
    operation: row.operation,
    targetId: row.target_id,
    payload: row.payload,
    batchItems: row.batch_items,
    beforeSnapshot: row.before_snapshot,
    expectedVersion: row.expected_version,
    proposalChecksum: row.proposal_checksum,
    idempotencyKey: row.idempotency_key,
    status: row.status as AiActionProposal['status'],
    approverMembershipId: row.approver_membership_id,
    approvedAt: row.approved_at ? iso(row.approved_at) : null,
    rejectionReason: row.rejection_reason,
    resultRecordId: row.result_record_id,
    resultVersion: row.result_version,
    errorCode: row.error_code,
    errorMessage: row.error_message,
    expiresAt: iso(row.expires_at),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    executedAt: row.executed_at ? iso(row.executed_at) : null,
  };
}

function mapSummary(row: SummaryRow): AiConversationSummary {
  return {
    id: row.id,
    appId: row.application_id,
    title: row.title,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

export class AiConversationRepository {
  constructor(private readonly pool: Pool) {}

  async create(
    tenantId: string,
    applicationId: string,
    membershipId: string,
    title: string,
  ): Promise<AiConversationSummary> {
    const result = await this.pool.query<SummaryRow>(
      `INSERT INTO ai_conversations
         (tenant_id, application_id, membership_id, title)
       VALUES ($1, $2, $3, $4)
       RETURNING id, application_id, title, created_at, updated_at`,
      [tenantId, applicationId, membershipId, title.slice(0, 200)],
    );
    return mapSummary(result.rows[0]);
  }

  async list(
    tenantId: string,
    applicationId: string,
    membershipId: string,
    limit = 50,
  ): Promise<AiConversationSummary[]> {
    const safeLimit = Math.max(1, Math.min(100, Math.trunc(limit)));
    const result = await this.pool.query<SummaryRow>(
      `SELECT id, application_id, title, created_at, updated_at
       FROM ai_conversations
       WHERE tenant_id = $1 AND application_id = $2 AND membership_id = $3
       ORDER BY updated_at DESC, id DESC
       LIMIT $4`,
      [tenantId, applicationId, membershipId, safeLimit],
    );
    return result.rows.map(mapSummary);
  }

  async get(
    tenantId: string,
    applicationId: string,
    membershipId: string,
    conversationId: string,
  ): Promise<AiConversationDetail | null> {
    const conversation = await this.pool.query<SummaryRow>(
      `SELECT id, application_id, title, created_at, updated_at
       FROM ai_conversations
       WHERE tenant_id = $1 AND application_id = $2
         AND membership_id = $3 AND id = $4`,
      [tenantId, applicationId, membershipId, conversationId],
    );
    if (!conversation.rowCount) return null;
    const messages = await this.pool.query<AiConversationMessage>(
      `SELECT id, role, status, content, response, created_at AS "createdAt"
       FROM ai_conversation_messages
       WHERE tenant_id = $1 AND application_id = $2 AND conversation_id = $3
         AND membership_id = $4
       ORDER BY created_at ASC, id ASC`,
      [tenantId, applicationId, conversationId, membershipId],
    );
    const proposalStates = await this.pool.query<ProposalStateRow>(
      `SELECT id, status, result_record_id, result_version, error_code,
              error_message, rejection_reason, approver_membership_id,
              approved_at, executed_at, updated_at
       FROM ai_action_proposals
       WHERE tenant_id = $1 AND application_id = $2
         AND conversation_id = $3 AND membership_id = $4`,
      [tenantId, applicationId, conversationId, membershipId],
    );
    const proposalStateById = new Map(
      proposalStates.rows.map((row) => [row.id, row]),
    );
    let messageRows = messages.rows;

    // Older action previews could create the conversation and proposal in
    // separate requests before the paired chat messages were persisted. If
    // that happened, reopening history used to show the empty welcome state
    // even though the proposal itself was still linked to the conversation.
    // Recover a read-only view from the proposal so existing conversations
    // remain usable; new writes still persist the normal user/assistant pair.
    if (!messageRows.length && proposalStates.rows.length) {
      const recovery = await this.pool.query<ProposalRecoveryRow>(
        `SELECT id, tenant_id, application_id, membership_id, conversation_id,
                tool, domain, operation, target_id, payload, batch_items,
                before_snapshot, expected_version, proposal_checksum,
                idempotency_key, status, approver_membership_id,
                approved_at, rejection_reason, result_record_id,
                result_version, error_code, error_message, expires_at,
                created_at, updated_at, executed_at
         FROM ai_action_proposals
         WHERE tenant_id = $1 AND application_id = $2
           AND conversation_id = $3 AND membership_id = $4
         ORDER BY created_at ASC, id ASC`,
        [tenantId, applicationId, conversationId, membershipId],
      );
      messageRows = recovery.rows.flatMap((row) => {
        const proposal = proposalForRecovery(row);
        return [
          {
            id: `recovered-${row.id}-user`,
            role: 'user' as const,
            status: null,
            content: conversation.rows[0].title,
            response: null,
            createdAt: proposal.createdAt,
          },
          {
            id: `recovered-${row.id}-assistant`,
            role: 'assistant' as const,
            status: null,
            content: `AI đề xuất ${proposal.tool}`,
            response: {
              status: 'action_proposal',
              proposal: toAiActionProposalView(proposal),
            },
            createdAt: proposal.createdAt,
          },
        ];
      });
    }
    return {
      ...mapSummary(conversation.rows[0]),
      messages: messageRows.map((row) => {
        const response = row.response;
        const storedProposal =
          response &&
          response.status === 'action_proposal' &&
          typeof response.proposal === 'object' &&
          response.proposal !== null
            ? (response.proposal as Record<string, unknown>)
            : null;
        const proposalId =
          typeof storedProposal?.id === 'string' ? storedProposal.id : null;
        const state = proposalId
          ? proposalStateById.get(proposalId)
          : undefined;
        const latestResponse =
          storedProposal && state
            ? {
                ...response,
                proposal: {
                  ...storedProposal,
                  status: state.status,
                  resultRecordId: state.result_record_id,
                  resultVersion: state.result_version,
                  errorCode: state.error_code,
                  errorMessage: state.error_message,
                  rejectionReason: state.rejection_reason,
                  approverMembershipId: state.approver_membership_id,
                  approvedAt: state.approved_at
                    ? new Date(state.approved_at).toISOString()
                    : null,
                  executedAt: state.executed_at
                    ? new Date(state.executed_at).toISOString()
                    : null,
                  updatedAt: new Date(state.updated_at).toISOString(),
                },
              }
            : response;
        return {
          ...row,
          response: latestResponse,
          createdAt: new Date(row.createdAt).toISOString(),
        };
      }),
    };
  }

  async addMessage(input: {
    tenantId: string;
    applicationId: string;
    membershipId: string;
    conversationId: string;
    role: 'user' | 'assistant';
    status: AiConversationMessage['status'];
    content: string;
    response?: unknown;
  }): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const conversation = await client.query(
        `SELECT 1 FROM ai_conversations
         WHERE tenant_id = $1 AND application_id = $2
           AND membership_id = $3 AND id = $4
         FOR UPDATE`,
        [
          input.tenantId,
          input.applicationId,
          input.membershipId,
          input.conversationId,
        ],
      );
      if (!conversation.rowCount) throw new Error('AI conversation not found');
      await client.query(
        `INSERT INTO ai_conversation_messages
           (tenant_id, application_id, conversation_id, membership_id,
            role, status, content, response)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
        [
          input.tenantId,
          input.applicationId,
          input.conversationId,
          input.membershipId,
          input.role,
          input.status,
          input.content,
          input.response === undefined ? null : JSON.stringify(input.response),
        ],
      );
      await client.query(
        `UPDATE ai_conversations SET updated_at = now()
         WHERE tenant_id = $1 AND application_id = $2 AND id = $3`,
        [input.tenantId, input.applicationId, input.conversationId],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}
