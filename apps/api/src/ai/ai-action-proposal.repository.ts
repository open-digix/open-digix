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
import {
  buildAiWritePreview,
  type AiWritePlan,
  type AiWritePreview,
} from './ai-write-tools';

export type AiActionProposalStatus =
  | 'proposed'
  | 'confirmed'
  | 'pending_approval'
  | 'executed'
  | 'rejected'
  | 'cancelled'
  | 'expired'
  | 'failed'
  | 'revoked'
  | 'restored';

export interface AiActionProposal {
  readonly id: string;
  readonly tenantId: string;
  readonly applicationId: string;
  readonly membershipId: string;
  readonly conversationId: string | null;
  readonly tool: AiWritePlan['tool'];
  readonly domain: string;
  readonly operation: string;
  readonly targetId: string | null;
  readonly payload: Record<string, unknown>;
  /** Phase 3 batch: extra plans beyond the first, or null. */
  readonly batchItems: AiWritePlan[] | null;
  readonly beforeSnapshot: Record<string, unknown> | null;
  readonly expectedVersion: number | null;
  readonly proposalChecksum: string;
  readonly idempotencyKey: string;
  readonly status: AiActionProposalStatus;
  readonly approverMembershipId: string | null;
  readonly approvedAt: string | null;
  readonly rejectionReason: string | null;
  readonly resultRecordId: string | null;
  readonly resultVersion: number | null;
  readonly errorCode: string | null;
  readonly errorMessage: string | null;
  readonly expiresAt: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly executedAt: string | null;
}

export interface AiActionProposalView extends AiActionProposal {
  readonly preview: AiWritePreview;
}

interface ProposalRow {
  id: string;
  tenant_id: string;
  application_id: string;
  membership_id: string;
  conversation_id: string | null;
  tool: string;
  domain: string;
  operation: string;
  target_id: string | null;
  payload: Record<string, unknown>;
  batch_items: AiWritePlan[] | null;
  before_snapshot: Record<string, unknown> | null;
  expected_version: number | null;
  proposal_checksum: string;
  idempotency_key: string;
  status: AiActionProposalStatus;
  approver_membership_id: string | null;
  approved_at: Date | string | null;
  rejection_reason: string | null;
  result_record_id: string | null;
  result_version: number | null;
  error_code: string | null;
  error_message: string | null;
  expires_at: Date | string;
  created_at: Date | string;
  updated_at: Date | string;
  executed_at: Date | string | null;
}

function iso(value: Date | string): string {
  return new Date(value).toISOString();
}

function nullableIso(value: Date | string | null): string | null {
  return value === null ? null : iso(value);
}

function mapProposal(row: ProposalRow): AiActionProposal {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    applicationId: row.application_id,
    membershipId: row.membership_id,
    conversationId: row.conversation_id,
    tool: row.tool as AiWritePlan['tool'],
    domain: row.domain,
    operation: row.operation,
    targetId: row.target_id,
    payload: row.payload,
    batchItems: row.batch_items,
    beforeSnapshot: row.before_snapshot,
    expectedVersion: row.expected_version,
    proposalChecksum: row.proposal_checksum,
    idempotencyKey: row.idempotency_key,
    status: row.status,
    approverMembershipId: row.approver_membership_id,
    approvedAt: nullableIso(row.approved_at),
    rejectionReason: row.rejection_reason,
    resultRecordId: row.result_record_id,
    resultVersion: row.result_version,
    errorCode: row.error_code,
    errorMessage: row.error_message,
    expiresAt: iso(row.expires_at),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    executedAt: nullableIso(row.executed_at),
  };
}

/** Public view returned by the API: proposal + before/after preview. */
export function toAiActionProposalView(
  proposal: AiActionProposal,
): AiActionProposalView {
  const plan: AiWritePlan = {
    tool: proposal.tool,
    domain: proposal.domain as AiWritePlan['domain'],
    operation: proposal.operation as AiWritePlan['operation'],
    targetId: proposal.targetId,
    payload: proposal.payload,
    expectedVersion: proposal.expectedVersion,
  };
  const before =
    proposal.beforeSnapshot && proposal.tool !== 'materials.create'
      ? (proposal.beforeSnapshot as Record<string, unknown>)
      : null;
  return { ...proposal, preview: buildAiWritePreview(plan, before) };
}

const COLUMNS = `id, tenant_id, application_id, membership_id, conversation_id,
  tool, domain, operation, target_id, payload, batch_items, before_snapshot,
  expected_version, proposal_checksum, idempotency_key, status,
  approver_membership_id, approved_at, rejection_reason,
  result_record_id, result_version, error_code, error_message,
  expires_at, created_at, updated_at, executed_at`;

export class AiActionProposalRepository {
  constructor(private readonly pool: Pool) {}

  async create(input: {
    tenantId: string;
    applicationId: string;
    membershipId: string;
    conversationId?: string | null;
    plan: AiWritePlan;
    batchItems?: AiWritePlan[] | null;
    beforeSnapshot: Record<string, unknown> | null;
    proposalChecksum: string;
    idempotencyKey: string;
    expiresAt: Date;
  }): Promise<AiActionProposal> {
    const result = await this.pool.query<ProposalRow>(
      `INSERT INTO ai_action_proposals
         (tenant_id, application_id, membership_id, conversation_id,
          tool, domain, operation, target_id, payload, batch_items,
          before_snapshot, expected_version, proposal_checksum,
          idempotency_key, status, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb,
               $11::jsonb, $12, $13, $14, 'proposed', $15)
       RETURNING ${COLUMNS}`,
      [
        input.tenantId,
        input.applicationId,
        input.membershipId,
        input.conversationId ?? null,
        input.plan.tool,
        input.plan.domain,
        input.plan.operation,
        input.plan.targetId,
        JSON.stringify(input.plan.payload),
        input.batchItems ? JSON.stringify(input.batchItems) : null,
        input.beforeSnapshot ? JSON.stringify(input.beforeSnapshot) : null,
        input.plan.expectedVersion,
        input.proposalChecksum,
        input.idempotencyKey,
        input.expiresAt,
      ],
    );
    return mapProposal(result.rows[0]);
  }

  /** Creator-scoped read: only the member who created the proposal sees it. */
  async get(
    tenantId: string,
    applicationId: string,
    membershipId: string,
    id: string,
  ): Promise<AiActionProposal | null> {
    const result = await this.pool.query<ProposalRow>(
      `SELECT ${COLUMNS} FROM ai_action_proposals
       WHERE tenant_id = $1 AND application_id = $2
         AND membership_id = $3 AND id = $4`,
      [tenantId, applicationId, membershipId, id],
    );
    return result.rows[0] ? mapProposal(result.rows[0]) : null;
  }

  /** App-scoped read, for a second approver (any membership in the app). */
  async getById(
    tenantId: string,
    applicationId: string,
    id: string,
  ): Promise<AiActionProposal | null> {
    const result = await this.pool.query<ProposalRow>(
      `SELECT ${COLUMNS} FROM ai_action_proposals
       WHERE tenant_id = $1 AND application_id = $2 AND id = $3`,
      [tenantId, applicationId, id],
    );
    return result.rows[0] ? mapProposal(result.rows[0]) : null;
  }

  async list(
    tenantId: string,
    applicationId: string,
    membershipId: string,
  ): Promise<AiActionProposal[]> {
    const result = await this.pool.query<ProposalRow>(
      `SELECT ${COLUMNS} FROM ai_action_proposals
       WHERE tenant_id = $1 AND application_id = $2 AND membership_id = $3
       ORDER BY created_at DESC, id DESC LIMIT 50`,
      [tenantId, applicationId, membershipId],
    );
    return result.rows.map(mapProposal);
  }

  /**
   * Conditional status transition. Returns null when the proposal is not
   * in one of the expected states, which makes double execution impossible
   * even under concurrent confirms.
   */
  async transition(
    tenantId: string,
    applicationId: string,
    id: string,
    from: readonly AiActionProposalStatus[],
    to: AiActionProposalStatus,
    patch: {
      resultRecordId?: string | null;
      resultVersion?: number | null;
      errorCode?: string | null;
      errorMessage?: string | null;
      approverMembershipId?: string | null;
      rejectionReason?: string | null;
      executedAt?: Date | null;
    } = {},
  ): Promise<AiActionProposal | null> {
    const result = await this.pool.query<ProposalRow>(
      `UPDATE ai_action_proposals SET
         status = $4,
         result_record_id = COALESCE($5, result_record_id),
         result_version = COALESCE($6, result_version),
         error_code = COALESCE($7, error_code),
         error_message = COALESCE($8, error_message),
         approver_membership_id = COALESCE($9, approver_membership_id),
         rejection_reason = COALESCE($10, rejection_reason),
         approved_at = CASE WHEN $9 IS NULL THEN approved_at ELSE now() END,
         executed_at = COALESCE($11, executed_at),
         updated_at = now()
       WHERE tenant_id = $1 AND application_id = $2 AND id = $3
         AND status = ANY($12::text[])
       RETURNING ${COLUMNS}`,
      [
        tenantId,
        applicationId,
        id,
        to,
        patch.resultRecordId ?? null,
        patch.resultVersion ?? null,
        patch.errorCode ?? null,
        patch.errorMessage ?? null,
        patch.approverMembershipId ?? null,
        patch.rejectionReason ?? null,
        patch.executedAt ?? null,
        [...from],
      ],
    );
    return result.rows[0] ? mapProposal(result.rows[0]) : null;
  }

  /** Executed proposals today (UTC day) — quota accounting, Decision 5. */
  async countExecutedToday(
    tenantId: string,
    membershipId: string | null,
  ): Promise<number> {
    const result = await this.pool.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM ai_action_proposals
       WHERE tenant_id = $1
         AND ($2::uuid IS NULL OR membership_id = $2)
         AND status = 'executed'
         AND executed_at >= date_trunc('day', now())`,
      [tenantId, membershipId],
    );
    return Number(result.rows[0]?.count ?? 0);
  }
}
