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

import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { Pool, PoolClient } from 'pg';
import { DATABASE_POOL } from '../database/database.module';
import { hashIdempotencyPayload } from '../idempotency/idempotency.service';
import type { PayrollComponent } from './payroll-formula';

export const PAYROLL_FEATURE = 'hr.payroll';

export interface PayrollScope {
  readonly tenantId: string;
  readonly appId: string;
  readonly membershipId: string;
}

type Db = Pool | PoolClient;
type Row = Record<string, unknown>;

const TS = (column: string, alias = column) =>
  `to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS ${alias}`;

export function payrollNotFound(): never {
  throw new NotFoundException({
    error: { code: 'PAYROLL_NOT_FOUND', message: 'Resource not found.' },
  });
}

export function payrollConflict(
  code: string,
  message?: string,
  reason?: string,
): never {
  throw new ConflictException({
    error: {
      code,
      message: message ?? 'Payroll operation conflicts with current state.',
      ...(reason ? { reason } : {}),
    },
  });
}

export function payrollForbidden(code: string, message: string): never {
  throw new ForbiddenException({ error: { code, message } });
}

function dbError(error: unknown): never {
  const constraint = (error as { constraint?: string }).constraint;
  if (constraint === 'payroll_periods_code_unique')
    payrollConflict(
      'PAYROLL_PERIOD_CODE_EXISTS',
      'Period code already exists.',
    );
  if (constraint === 'payroll_rule_sets_code_revision_unique')
    payrollConflict('VERSION_CONFLICT');
  if (constraint === 'payroll_runs_run_no_unique')
    payrollConflict('VERSION_CONFLICT');
  if (constraint === 'payroll_runs_one_approved_per_period')
    payrollConflict('PAYROLL_PERIOD_CLOSED', 'The period is already closed.');
  if (
    constraint === 'payroll_runs_no_self_decision' ||
    constraint === 'payroll_rule_sets_no_self_approval' ||
    constraint === 'payroll_rule_sets_no_self_rejection'
  )
    payrollForbidden(
      'PAYROLL_SELF_APPROVAL',
      'The author or submitter cannot approve or reject their own work.',
    );
  if (constraint === 'payroll_input_lines_membership_fk')
    throw new UnprocessableEntityException({
      error: {
        code: 'PAYROLL_MEMBERSHIP_INVALID',
        message: 'A linked account is not a member of this tenant.',
      },
    });
  if ((error as { code?: string }).code === '23503') payrollNotFound();
  throw error;
}

export function mapRuleSet(row: Row) {
  return {
    id: row.id as string,
    code: row.code as string,
    revision: row.revision as number,
    name: row.name as string,
    inputs: row.inputs as string[],
    components: row.components as PayrollComponent[],
    status: row.status as 'draft' | 'approved' | 'rejected',
    createdByMembershipId: row.created_by_membership_id as string,
    approvedByMembershipId: (row.approved_by_membership_id as string) ?? null,
    approvedAt: (row.approved_at as string) ?? null,
    rejectedByMembershipId: (row.rejected_by_membership_id as string) ?? null,
    rejectedAt: (row.rejected_at as string) ?? null,
    rejectionReason: (row.rejection_reason as string) ?? null,
    createdAt: row.created_at as string,
  };
}
export type RuleSet = ReturnType<typeof mapRuleSet>;

export function mapPeriod(row: Row) {
  return {
    id: row.id as string,
    code: row.code as string,
    name: row.name as string,
    startDate: row.start_date as string,
    endDate: row.end_date as string,
    status: row.status as 'open' | 'closed',
    closedRunId: row.closed_run_id as string | null,
    version: row.lock_version as number,
    createdAt: row.created_at as string,
  };
}
export type Period = ReturnType<typeof mapPeriod>;

export function mapBatch(row: Row) {
  return {
    id: row.id as string,
    periodId: row.period_id as string,
    sourceType: row.source_type as string,
    sourceRef: (row.source_ref as string) ?? null,
    sourceRevision: (row.source_revision as string) ?? null,
    checksum: row.checksum as string,
    lineCount: row.line_count as number,
    createdByMembershipId: row.created_by_membership_id as string,
    createdAt: row.created_at as string,
  };
}

export function mapRun(row: Row) {
  return {
    id: row.id as string,
    periodId: row.period_id as string,
    runNo: row.run_no as number,
    ruleSetId: row.rule_set_id as string,
    inputBatchId: row.input_batch_id as string,
    inputHash: (row.input_hash as string).trim(),
    status: row.status as
      'draft' | 'submitted' | 'approved' | 'rejected' | 'superseded',
    lineCount: row.line_count as number,
    blockedCount: row.blocked_count as number,
    totalGross: row.total_gross as string,
    totalDeductions: row.total_deductions as string,
    totalNet: row.total_net as string,
    createdByMembershipId: row.created_by_membership_id as string,
    submittedByMembershipId: (row.submitted_by_membership_id as string) ?? null,
    submittedAt: (row.submitted_at as string) ?? null,
    decidedByMembershipId: (row.decided_by_membership_id as string) ?? null,
    decidedAt: (row.decided_at as string) ?? null,
    decisionReason: (row.decision_reason as string) ?? null,
    version: row.lock_version as number,
    createdAt: row.created_at as string,
  };
}
export type Run = ReturnType<typeof mapRun>;

export function mapLine(row: Row) {
  return {
    employeeRecordId: row.employee_record_id as string,
    employeeCode: row.employee_code as string,
    fullName: row.full_name as string,
    membershipId: (row.membership_id as string) ?? null,
    status: row.status as 'ok' | 'blocked',
    errorCode: (row.error_code as string) ?? null,
    components: row.components as unknown[],
    gross: (row.gross as string) ?? null,
    deductions: (row.deductions as string) ?? null,
    net: (row.net as string) ?? null,
  };
}

const RULE_SET_COLUMNS = `id, code, revision, name, inputs, components, status,
  created_by_membership_id, approved_by_membership_id,
  ${TS('approved_at')}, rejected_by_membership_id,
  ${TS('rejected_at')}, rejection_reason, ${TS('created_at')}`;
const PERIOD_COLUMNS = `id, code, name, start_date::text AS start_date,
  end_date::text AS end_date, status, closed_run_id, lock_version, ${TS('created_at')}`;
const BATCH_COLUMNS = `id, period_id, source_type, source_ref, source_revision,
  checksum, line_count, created_by_membership_id, ${TS('created_at')}`;
const RUN_COLUMNS = `id, period_id, run_no, rule_set_id, input_batch_id,
  input_hash, status, line_count, blocked_count, total_gross::text AS total_gross,
  total_deductions::text AS total_deductions, total_net::text AS total_net,
  created_by_membership_id, submitted_by_membership_id, ${TS('submitted_at')},
  decided_by_membership_id, ${TS('decided_at')}, decision_reason, lock_version,
  ${TS('created_at')}`;
const LINE_COLUMNS = `employee_record_id, employee_code, full_name, membership_id,
  status, error_code, components, gross::text AS gross,
  deductions::text AS deductions, net::text AS net`;

@Injectable()
export class PayrollRepository {
  constructor(@Inject(DATABASE_POOL) private readonly pool: Pool) {}

  /** The latest published v2.5 version must enable hr.payroll v1. */
  async version(scope: PayrollScope, db: Db = this.pool): Promise<string> {
    const result = await db.query<{ id: string }>(
      `SELECT id FROM (
         SELECT id, schema_version, definition FROM application_versions
         WHERE tenant_id = $1 AND application_id = $2 AND status = 'published'
         ORDER BY version DESC LIMIT 1
       ) published
       WHERE schema_version = '2.5'
         AND definition->'features' @> jsonb_build_array(
           jsonb_build_object('id', $3::text, 'version', 1)
         )`,
      [scope.tenantId, scope.appId, PAYROLL_FEATURE],
    );
    if (!result.rows[0]) payrollNotFound();
    return result.rows[0].id;
  }

  // ---------- rule sets ----------

  async listRuleSets(scope: PayrollScope) {
    const result = await this.pool.query<Row>(
      `SELECT ${RULE_SET_COLUMNS} FROM payroll_rule_sets
       WHERE tenant_id = $1 AND application_id = $2
       ORDER BY code, revision DESC`,
      [scope.tenantId, scope.appId],
    );
    return result.rows.map(mapRuleSet);
  }

  async ruleSet(
    scope: PayrollScope,
    id: string,
    db: Db = this.pool,
    lock = false,
  ) {
    const result = await db.query<Row>(
      `SELECT ${RULE_SET_COLUMNS} FROM payroll_rule_sets
       WHERE tenant_id = $1 AND application_id = $2 AND id = $3
       ${lock ? 'FOR UPDATE' : ''}`,
      [scope.tenantId, scope.appId, id],
    );
    return result.rows[0] ? mapRuleSet(result.rows[0]) : payrollNotFound();
  }

  async insertRuleSet(
    client: PoolClient,
    scope: PayrollScope,
    versionId: string,
    input: {
      code: string;
      name: string;
      inputs: string[];
      components: PayrollComponent[];
    },
  ) {
    // Serialize revisions of one code inside the tenant/app.
    await client.query<Row>(
      'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
      [`payroll-rule:${scope.tenantId}:${scope.appId}:${input.code}`],
    );
    const result = await client.query<Row>(
      `INSERT INTO payroll_rule_sets (tenant_id, application_id,
         application_version_id, code, revision, name, inputs, components,
         created_by_membership_id)
       SELECT $1::uuid, $2::uuid, $3::uuid, $4::varchar, COALESCE(MAX(revision), 0) + 1, $5, $6::text[], $7::jsonb, $8::uuid
       FROM payroll_rule_sets
       WHERE tenant_id = $1::uuid AND application_id = $2::uuid AND code = $4::varchar
       RETURNING ${RULE_SET_COLUMNS}`,
      [
        scope.tenantId,
        scope.appId,
        versionId,
        input.code,
        input.name,
        input.inputs,
        JSON.stringify(input.components),
        scope.membershipId,
      ],
    );
    return mapRuleSet(result.rows[0]);
  }

  async approveRuleSet(client: PoolClient, scope: PayrollScope, id: string) {
    const result = await client.query<Row>(
      `UPDATE payroll_rule_sets SET status = 'approved',
         approved_by_membership_id = $4, approved_at = now()
       WHERE tenant_id = $1 AND application_id = $2 AND id = $3 AND status = 'draft'
       RETURNING ${RULE_SET_COLUMNS}`,
      [scope.tenantId, scope.appId, id, scope.membershipId],
    );
    return result.rows[0]
      ? mapRuleSet(result.rows[0])
      : payrollConflict('PAYROLL_RULE_SET_NOT_DRAFT');
  }

  async rejectRuleSet(
    client: PoolClient,
    scope: PayrollScope,
    id: string,
    reason: string,
  ) {
    const result = await client.query<Row>(
      `UPDATE payroll_rule_sets SET status = 'rejected',
         rejected_by_membership_id = $4, rejected_at = now(),
         rejection_reason = $5
       WHERE tenant_id = $1 AND application_id = $2 AND id = $3 AND status = 'draft'
       RETURNING ${RULE_SET_COLUMNS}`,
      [scope.tenantId, scope.appId, id, scope.membershipId, reason],
    );
    return result.rows[0]
      ? mapRuleSet(result.rows[0])
      : payrollConflict('PAYROLL_RULE_SET_NOT_DRAFT');
  }

  // ---------- periods ----------

  async listPeriods(scope: PayrollScope) {
    const result = await this.pool.query<Row>(
      `SELECT ${PERIOD_COLUMNS} FROM payroll_periods
       WHERE tenant_id = $1 AND application_id = $2
       ORDER BY start_date DESC, id DESC`,
      [scope.tenantId, scope.appId],
    );
    return result.rows.map(mapPeriod);
  }

  async period(
    scope: PayrollScope,
    id: string,
    db: Db = this.pool,
    lock = false,
  ) {
    const result = await db.query<Row>(
      `SELECT ${PERIOD_COLUMNS} FROM payroll_periods
       WHERE tenant_id = $1 AND application_id = $2 AND id = $3
       ${lock ? 'FOR UPDATE' : ''}`,
      [scope.tenantId, scope.appId, id],
    );
    return result.rows[0] ? mapPeriod(result.rows[0]) : payrollNotFound();
  }

  async insertPeriod(
    client: PoolClient,
    scope: PayrollScope,
    versionId: string,
    input: { code: string; name: string; startDate: string; endDate: string },
  ) {
    const result = await client.query<Row>(
      `INSERT INTO payroll_periods (tenant_id, application_id,
         application_version_id, code, name, start_date, end_date,
         created_by_membership_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING ${PERIOD_COLUMNS}`,
      [
        scope.tenantId,
        scope.appId,
        versionId,
        input.code,
        input.name,
        input.startDate,
        input.endDate,
        scope.membershipId,
      ],
    );
    return mapPeriod(result.rows[0]);
  }

  async closePeriod(
    client: PoolClient,
    scope: PayrollScope,
    id: string,
    runId: string,
  ) {
    await client.query<Row>(
      `UPDATE payroll_periods SET status = 'closed', closed_run_id = $4,
         lock_version = lock_version + 1, updated_at = now()
       WHERE tenant_id = $1 AND application_id = $2 AND id = $3 AND status = 'open'`,
      [scope.tenantId, scope.appId, id, runId],
    );
  }

  // ---------- inputs ----------

  async listBatches(scope: PayrollScope, periodId: string) {
    const result = await this.pool.query<Row>(
      `SELECT ${BATCH_COLUMNS} FROM payroll_input_batches
       WHERE tenant_id = $1 AND application_id = $2 AND period_id = $3
       ORDER BY created_at DESC, id DESC`,
      [scope.tenantId, scope.appId, periodId],
    );
    return result.rows.map(mapBatch);
  }

  async batch(
    scope: PayrollScope,
    periodId: string,
    id: string,
    db: Db = this.pool,
  ) {
    const result = await db.query<Row>(
      `SELECT ${BATCH_COLUMNS} FROM payroll_input_batches
       WHERE tenant_id = $1 AND application_id = $2 AND period_id = $3 AND id = $4`,
      [scope.tenantId, scope.appId, periodId, id],
    );
    return result.rows[0] ? mapBatch(result.rows[0]) : payrollNotFound();
  }

  async batchLines(scope: PayrollScope, batchId: string, db: Db = this.pool) {
    const result = await db.query<Row>(
      `SELECT employee_record_id, employee_code, full_name, membership_id, input_values
       FROM payroll_input_lines
       WHERE tenant_id = $1 AND application_id = $2 AND batch_id = $3
       ORDER BY employee_code, employee_record_id`,
      [scope.tenantId, scope.appId, batchId],
    );
    return result.rows.map((row) => ({
      employeeRecordId: row.employee_record_id as string,
      employeeCode: row.employee_code as string,
      fullName: row.full_name as string,
      membershipId: (row.membership_id as string) ?? null,
      values: row.input_values as Record<string, string>,
    }));
  }

  async insertBatch(
    client: PoolClient,
    scope: PayrollScope,
    periodId: string,
    input: {
      sourceType: string;
      sourceRef: string | null;
      sourceRevision: string | null;
      checksum: string;
      lines: readonly {
        employeeRecordId: string;
        employeeCode: string;
        fullName: string;
        membershipId: string | null;
        values: Record<string, string>;
      }[];
    },
  ) {
    const result = await client.query<Row>(
      `INSERT INTO payroll_input_batches (tenant_id, application_id, period_id,
         source_type, source_ref, source_revision, checksum, line_count,
         created_by_membership_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING ${BATCH_COLUMNS}`,
      [
        scope.tenantId,
        scope.appId,
        periodId,
        input.sourceType,
        input.sourceRef,
        input.sourceRevision,
        input.checksum,
        input.lines.length,
        scope.membershipId,
      ],
    );
    const batch = mapBatch(result.rows[0]);
    await client.query<Row>(
      `INSERT INTO payroll_input_lines (tenant_id, application_id, batch_id,
         employee_record_id, employee_code, full_name, membership_id, input_values)
       SELECT $1, $2, $3, l.employee_record_id, l.employee_code, l.full_name,
              l.membership_id, l.input_values
       FROM jsonb_to_recordset($4::jsonb) AS l(employee_record_id uuid,
         employee_code text, full_name text, membership_id uuid, input_values jsonb)`,
      [
        scope.tenantId,
        scope.appId,
        batch.id,
        JSON.stringify(
          input.lines.map((line) => ({
            employee_record_id: line.employeeRecordId,
            employee_code: line.employeeCode,
            full_name: line.fullName,
            membership_id: line.membershipId,
            input_values: line.values,
          })),
        ),
      ],
    );
    return batch;
  }

  async matchingSourceBatch(
    client: PoolClient,
    scope: PayrollScope,
    periodId: string,
    sourceRef: string,
    sourceRevision: string,
    checksum: string,
  ) {
    const result = await client.query<Row>(
      `SELECT ${BATCH_COLUMNS} FROM payroll_input_batches
       WHERE tenant_id=$1 AND application_id=$2 AND period_id=$3
         AND source_ref=$4 AND source_revision=$5 AND checksum=$6
       ORDER BY created_at ASC LIMIT 1`,
      [
        scope.tenantId,
        scope.appId,
        periodId,
        sourceRef,
        sourceRevision,
        checksum,
      ],
    );
    return result.rows[0] ? mapBatch(result.rows[0]) : null;
  }

  // ---------- runs ----------

  async listRuns(scope: PayrollScope, periodId: string) {
    const result = await this.pool.query<Row>(
      `SELECT ${RUN_COLUMNS} FROM payroll_runs
       WHERE tenant_id = $1 AND application_id = $2 AND period_id = $3
       ORDER BY run_no DESC`,
      [scope.tenantId, scope.appId, periodId],
    );
    return result.rows.map(mapRun);
  }

  async run(scope: PayrollScope, id: string, db: Db = this.pool, lock = false) {
    const result = await db.query<Row>(
      `SELECT ${RUN_COLUMNS} FROM payroll_runs
       WHERE tenant_id = $1 AND application_id = $2 AND id = $3
       ${lock ? 'FOR UPDATE' : ''}`,
      [scope.tenantId, scope.appId, id],
    );
    return result.rows[0] ? mapRun(result.rows[0]) : payrollNotFound();
  }

  async runLines(scope: PayrollScope, runId: string) {
    const result = await this.pool.query<Row>(
      `SELECT ${LINE_COLUMNS} FROM payroll_lines
       WHERE tenant_id = $1 AND application_id = $2 AND run_id = $3
       ORDER BY employee_code, employee_record_id`,
      [scope.tenantId, scope.appId, runId],
    );
    return result.rows.map(mapLine);
  }

  async insertRun(
    client: PoolClient,
    scope: PayrollScope,
    versionId: string,
    input: {
      periodId: string;
      ruleSetId: string;
      inputBatchId: string;
      inputHash: string;
      lines: readonly {
        employeeRecordId: string;
        employeeCode: string;
        fullName: string;
        membershipId: string | null;
        status: 'ok' | 'blocked';
        errorCode: string | null;
        components: readonly unknown[];
        gross: string | null;
        deductions: string | null;
        net: string | null;
      }[];
    },
  ) {
    // Any open run of this period is replaced by the new calculation.
    await client.query<Row>(
      `UPDATE payroll_runs SET status = 'superseded',
         lock_version = lock_version + 1, updated_at = now()
       WHERE tenant_id = $1 AND application_id = $2 AND period_id = $3
         AND status IN ('draft', 'submitted')`,
      [scope.tenantId, scope.appId, input.periodId],
    );
    const result = await client.query<Row>(
      `INSERT INTO payroll_runs (tenant_id, application_id, application_version_id,
         period_id, run_no, rule_set_id, input_batch_id, input_hash, line_count,
         blocked_count, total_gross, total_deductions, total_net,
         created_by_membership_id)
       SELECT $1::uuid, $2::uuid, $3::uuid, $4::uuid,
         COALESCE((SELECT MAX(run_no) FROM payroll_runs
                   WHERE tenant_id = $1::uuid AND application_id = $2::uuid
                     AND period_id = $4::uuid), 0) + 1,
         $5::uuid, $6::uuid, $7, $8::int, $9::int, $10::numeric, $11::numeric,
         $12::numeric, $13::uuid
       RETURNING ${RUN_COLUMNS}`,
      [
        scope.tenantId,
        scope.appId,
        versionId,
        input.periodId,
        input.ruleSetId,
        input.inputBatchId,
        input.inputHash,
        input.lines.length,
        input.lines.filter((line) => line.status === 'blocked').length,
        sum(input.lines.map((line) => line.gross)),
        sum(input.lines.map((line) => line.deductions)),
        sum(input.lines.map((line) => line.net)),
        scope.membershipId,
      ],
    );
    const run = mapRun(result.rows[0]);
    await client.query<Row>(
      `INSERT INTO payroll_lines (tenant_id, application_id, run_id,
         employee_record_id, employee_code, full_name, membership_id, status,
         error_code, components, gross, deductions, net)
       SELECT $1, $2, $3, l.employee_record_id, l.employee_code, l.full_name,
              l.membership_id, l.status, l.error_code, l.components,
              l.gross, l.deductions, l.net
       FROM jsonb_to_recordset($4::jsonb) AS l(employee_record_id uuid,
         employee_code text, full_name text, membership_id uuid, status text,
         error_code text, components jsonb, gross numeric, deductions numeric,
         net numeric)`,
      [
        scope.tenantId,
        scope.appId,
        run.id,
        JSON.stringify(
          input.lines.map((line) => ({
            employee_record_id: line.employeeRecordId,
            employee_code: line.employeeCode,
            full_name: line.fullName,
            membership_id: line.membershipId,
            status: line.status,
            error_code: line.errorCode,
            components: line.components,
            gross: line.gross,
            deductions: line.deductions,
            net: line.net,
          })),
        ),
      ],
    );
    return run;
  }

  async transitionRun(
    client: PoolClient,
    scope: PayrollScope,
    id: string,
    expectedVersion: number,
    from: string,
    to: 'submitted' | 'approved' | 'rejected',
    reason: string | null = null,
  ) {
    const actorColumn = to === 'submitted' ? 'submitted' : 'decided';
    const result = await client.query<Row>(
      `UPDATE payroll_runs SET status = $6,
         ${actorColumn}_by_membership_id = $7, ${actorColumn}_at = now(),
         decision_reason = COALESCE($8, decision_reason),
         lock_version = lock_version + 1, updated_at = now()
       WHERE tenant_id = $1 AND application_id = $2 AND id = $3
         AND lock_version = $4 AND status = $5
       RETURNING ${RUN_COLUMNS}`,
      [
        scope.tenantId,
        scope.appId,
        id,
        expectedVersion,
        from,
        to,
        scope.membershipId,
        reason,
      ],
    );
    return result.rows[0]
      ? mapRun(result.rows[0])
      : payrollConflict('VERSION_CONFLICT');
  }

  // ---------- members ----------

  /** Thành viên đang hoạt động có ít nhất một vai trò trong app. Không trả email. */
  async appMembers(scope: PayrollScope) {
    const result = await this.pool.query<Row>(
      `SELECT DISTINCT m.id AS membership_id,
              COALESCE(NULLIF(btrim(u.display_name), ''), 'Thành viên') AS display_name
       FROM app_membership_roles r
       JOIN tenant_memberships m ON m.tenant_id = r.tenant_id AND m.id = r.membership_id
       JOIN identity_users u ON u.id = m.user_id
       WHERE r.tenant_id = $1 AND r.application_id = $2 AND m.status = 'active'
       ORDER BY display_name, membership_id`,
      [scope.tenantId, scope.appId],
    );
    return result.rows.map((row) => ({
      membershipId: row.membership_id as string,
      displayName: row.display_name as string,
    }));
  }

  // ---------- payslips ----------

  async myPayslips(scope: PayrollScope) {
    const result = await this.pool.query<Row>(
      `SELECT p.id AS period_id, p.code AS period_code, p.name AS period_name,
              p.start_date::text AS start_date, p.end_date::text AS end_date,
              r.id AS run_id, r.run_no, ${TS('r.decided_at', 'approved_at')},
              l.employee_record_id, l.employee_code, l.full_name, l.membership_id,
              l.status, l.error_code, l.components, l.gross::text AS gross,
              l.deductions::text AS deductions, l.net::text AS net
       FROM payroll_lines l
       JOIN payroll_runs r ON r.tenant_id = l.tenant_id
        AND r.application_id = l.application_id AND r.id = l.run_id
       JOIN payroll_periods p ON p.tenant_id = r.tenant_id
        AND p.application_id = r.application_id AND p.id = r.period_id
       WHERE l.tenant_id = $1 AND l.application_id = $2
         AND l.membership_id = $3 AND r.status = 'approved'
       ORDER BY p.start_date DESC`,
      [scope.tenantId, scope.appId, scope.membershipId],
    );
    return result.rows.map((row) => ({
      periodId: row.period_id as string,
      periodCode: row.period_code as string,
      periodName: row.period_name as string,
      startDate: row.start_date as string,
      endDate: row.end_date as string,
      runId: row.run_id as string,
      runNo: row.run_no as number,
      approvedAt: row.approved_at as string,
      ...mapLine(row),
    }));
  }

  // ---------- idempotent writes ----------

  async write<T>(
    scope: PayrollScope,
    action: string,
    key: string,
    payload: unknown,
    status: 200 | 201,
    operation: (client: PoolClient, versionId: string) => Promise<T>,
  ): Promise<T> {
    const client = await this.pool.connect();
    const hash = hashIdempotencyPayload(payload);
    const values = [
      scope.tenantId,
      scope.appId,
      scope.membershipId,
      action,
      key,
    ];
    try {
      await client.query('BEGIN');
      const versionId = await this.version(scope, client);
      const claim = await client.query<Row>(
        `INSERT INTO idempotency_keys
          (tenant_id, application_id, actor_membership_id, action, idempotency_key, request_hash)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (tenant_id, application_id, actor_membership_id, action, idempotency_key)
         DO NOTHING RETURNING id`,
        [...values, hash],
      );
      if (!claim.rowCount) {
        const previous = await client.query<{
          request_hash: string;
          status: string;
          response_body: T;
        }>(
          `SELECT request_hash, status, response_body FROM idempotency_keys
           WHERE tenant_id = $1 AND application_id = $2 AND actor_membership_id = $3
             AND action = $4 AND idempotency_key = $5`,
          values,
        );
        const row = previous.rows[0];
        if (!row || row.request_hash !== hash)
          payrollConflict('IDEMPOTENCY_KEY_REUSED');
        if (row.status !== 'completed')
          payrollConflict('IDEMPOTENCY_IN_PROGRESS');
        await client.query('COMMIT');
        return row.response_body;
      }
      const response = await operation(client, versionId);
      await client.query<Row>(
        `UPDATE idempotency_keys SET status = 'completed', response_status = $7,
                response_body = $6::jsonb, updated_at = now()
         WHERE tenant_id = $1 AND application_id = $2 AND actor_membership_id = $3
           AND action = $4 AND idempotency_key = $5`,
        [...values, JSON.stringify(response), status],
      );
      await client.query('COMMIT');
      return response;
    } catch (error) {
      await client.query('ROLLBACK');
      return dbError(error);
    } finally {
      client.release();
    }
  }
}

/** Exact decimal sum of non-null amounts as a numeric string. */
function sum(values: readonly (string | null)[]): string {
  const scale = 10000n;
  let total = 0n;
  for (const value of values) {
    if (value === null) continue;
    const negative = value.startsWith('-');
    const [whole, fraction = ''] = (negative ? value.slice(1) : value).split(
      '.',
    );
    const scaled =
      BigInt(whole) * scale + BigInt(fraction.padEnd(4, '0').slice(0, 4));
    total += negative ? -scaled : scaled;
  }
  const negative = total < 0n;
  const abs = negative ? -total : total;
  return `${negative ? '-' : ''}${abs / scale}.${(abs % scale).toString().padStart(4, '0')}`;
}
