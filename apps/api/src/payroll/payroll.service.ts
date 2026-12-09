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

import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { computeLine } from './payroll-formula';
import type {
  CompleteSourceInput,
  InputBatchInput,
  PeriodInput,
  RuleSetInput,
} from './payroll.input';
import { invalid } from './payroll.input';
import {
  payrollConflict,
  payrollForbidden,
  PayrollRepository,
  type PayrollScope,
  type Period,
} from './payroll.repository';
import {
  PAYROLL_SOURCE,
  type PayrollSourceLine,
  type PayrollSourcePort,
} from './payroll-sources';

function sha256(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

/** Stable checksum of input lines, independent of submission order. */
export function batchChecksum(lines: readonly PayrollSourceLine[]): string {
  return sha256(
    [...lines]
      .sort((a, b) => a.employeeRecordId.localeCompare(b.employeeRecordId))
      .map((line) => [
        line.employeeRecordId,
        line.employeeCode,
        line.fullName,
        line.membershipId,
        Object.keys(line.values)
          .sort()
          .map((key) => [key, line.values[key]]),
      ]),
  );
}

function requireOpen(period: Period): void {
  if (period.status !== 'open')
    payrollConflict('PAYROLL_PERIOD_CLOSED', 'The period is already closed.');
}

@Injectable()
export class PayrollService {
  constructor(
    private readonly repository: PayrollRepository,
    @Inject(PAYROLL_SOURCE) private readonly sources: PayrollSourcePort,
  ) {}

  // ---------- rule sets ----------

  async listRuleSets(scope: PayrollScope) {
    await this.repository.version(scope);
    return { items: await this.repository.listRuleSets(scope) };
  }

  async ruleSet(scope: PayrollScope, id: string) {
    await this.repository.version(scope);
    return this.repository.ruleSet(scope, id);
  }

  createRuleSet(scope: PayrollScope, key: string, input: RuleSetInput) {
    return this.repository.write(
      scope,
      'hr.payroll.rules.create',
      key,
      input,
      201,
      (client, versionId) =>
        this.repository.insertRuleSet(client, scope, versionId, input),
    );
  }

  approveRuleSet(scope: PayrollScope, id: string, key: string) {
    return this.repository.write(
      scope,
      'hr.payroll.rules.approve',
      key,
      { id },
      200,
      async (client) => {
        const current = await this.repository.ruleSet(scope, id, client, true);
        if (current.status !== 'draft')
          payrollConflict('PAYROLL_RULE_SET_NOT_DRAFT');
        if (current.createdByMembershipId === scope.membershipId)
          payrollForbidden(
            'PAYROLL_SELF_APPROVAL',
            'The author cannot approve their own rule set.',
          );
        return this.repository.approveRuleSet(client, scope, id);
      },
    );
  }

  rejectRuleSet(scope: PayrollScope, id: string, key: string, reason: string) {
    return this.repository.write(
      scope,
      'hr.payroll.rules.reject',
      key,
      { id, reason },
      200,
      async (client) => {
        const current = await this.repository.ruleSet(scope, id, client, true);
        if (current.status !== 'draft')
          payrollConflict('PAYROLL_RULE_SET_NOT_DRAFT');
        if (current.createdByMembershipId === scope.membershipId)
          payrollForbidden(
            'PAYROLL_SELF_APPROVAL',
            'The author cannot reject their own rule set.',
          );
        return this.repository.rejectRuleSet(client, scope, id, reason);
      },
    );
  }

  // ---------- periods ----------

  async listPeriods(scope: PayrollScope) {
    await this.repository.version(scope);
    return { items: await this.repository.listPeriods(scope) };
  }

  async period(scope: PayrollScope, id: string) {
    await this.repository.version(scope);
    const period = await this.repository.period(scope, id);
    return {
      ...period,
      inputBatches: await this.repository.listBatches(scope, id),
      runs: await this.repository.listRuns(scope, id),
    };
  }

  createPeriod(scope: PayrollScope, key: string, input: PeriodInput) {
    return this.repository.write(
      scope,
      'hr.payroll.periods.create',
      key,
      input,
      201,
      (client, versionId) =>
        this.repository.insertPeriod(client, scope, versionId, input),
    );
  }

  // ---------- inputs ----------

  async batchLines(scope: PayrollScope, periodId: string, batchId: string) {
    await this.repository.version(scope);
    const batch = await this.repository.batch(scope, periodId, batchId);
    return {
      ...batch,
      lines: await this.repository.batchLines(scope, batchId),
    };
  }

  importManual(
    scope: PayrollScope,
    periodId: string,
    key: string,
    input: InputBatchInput,
  ) {
    return this.repository.write(
      scope,
      'hr.payroll.inputs.import',
      key,
      { periodId, ...input },
      201,
      async (client) => {
        requireOpen(
          await this.repository.period(scope, periodId, client, true),
        );
        await this.requireMembers(client, scope, input.lines);
        return this.repository.insertBatch(client, scope, periodId, {
          sourceType: 'manual',
          sourceRef: input.sourceRef,
          sourceRevision: null,
          checksum: batchChecksum(input.lines),
          lines: input.lines,
        });
      },
    );
  }

  /** Pull a new batch from the connected Employee/Attendance sources. */
  syncFromSources(scope: PayrollScope, periodId: string, key: string) {
    return this.repository.write(
      scope,
      'hr.payroll.inputs.sync',
      key,
      { periodId },
      201,
      async (client) => {
        const period = await this.repository.period(
          scope,
          periodId,
          client,
          true,
        );
        requireOpen(period);
        const result = await this.sources.load(scope, period);
        if (result.status === 'blocked_source')
          payrollConflict(
            'PAYROLL_SOURCE_BLOCKED',
            `Payroll source is not available: ${result.reason}.`,
            result.reason,
          );
        if (result.lines.length === 0)
          payrollConflict('PAYROLL_SOURCE_EMPTY', 'The source has no lines.');
        const checksum = batchChecksum(result.lines);
        const existing = await this.repository.matchingSourceBatch(
          client,
          scope,
          periodId,
          result.sourceRef,
          result.sourceRevision,
          checksum,
        );
        if (existing) return existing;
        return this.repository.insertBatch(client, scope, periodId, {
          sourceType: result.sourceType,
          sourceRef: result.sourceRef,
          sourceRevision: result.sourceRevision,
          checksum,
          lines: result.lines,
        });
      },
    );
  }

  /** Merge operator-supplied inputs with an immutable confirmed attendance batch. */
  completeSourceBatch(
    scope: PayrollScope,
    periodId: string,
    key: string,
    input: CompleteSourceInput,
  ) {
    return this.repository.write(
      scope,
      'hr.payroll.inputs.complete',
      key,
      { periodId, ...input },
      201,
      async (client) => {
        requireOpen(
          await this.repository.period(scope, periodId, client, true),
        );
        const rule = await this.repository.ruleSet(
          scope,
          input.ruleSetId,
          client,
        );
        if (rule.status !== 'approved')
          payrollConflict('PAYROLL_RULE_SET_NOT_APPROVED');
        const source = await this.repository.batch(
          scope,
          periodId,
          input.sourceBatchId,
          client,
        );
        if (source.sourceType !== 'attendance_snapshot')
          payrollConflict(
            'PAYROLL_SOURCE_BLOCKED',
            'Only confirmed attendance batches can be completed.',
          );
        const lines = await this.repository.batchLines(
          scope,
          source.id,
          client,
        );
        const supplements = new Map(
          input.supplements.map((item) => [item.employeeRecordId, item.values]),
        );
        if (lines.length !== supplements.size)
          invalid('supplements', 'Supply one entry per source employee.');
        const completed = lines.map((line) => {
          const values = supplements.get(line.employeeRecordId);
          if (!values)
            invalid('supplements', 'Supply one entry per source employee.');
          const missing = rule.inputs.filter(
            (name) => !Object.hasOwn(line.values, name),
          );
          if (
            missing.length !== Object.keys(values).length ||
            missing.some((name) => !Object.hasOwn(values, name))
          )
            invalid('supplements', 'Only missing rule inputs may be supplied.');
          return { ...line, values: { ...line.values, ...values } };
        });
        const checksum = batchChecksum(completed);
        const sourceRef = `completed-from:${source.id}`;
        const sourceRevision = source.checksum;
        const existing = await this.repository.matchingSourceBatch(
          client,
          scope,
          periodId,
          sourceRef,
          sourceRevision,
          checksum,
        );
        if (existing) return existing;
        return this.repository.insertBatch(client, scope, periodId, {
          sourceType: 'manual',
          sourceRef,
          sourceRevision,
          checksum,
          lines: completed,
        });
      },
    );
  }

  // ---------- runs ----------

  async run(scope: PayrollScope, id: string) {
    await this.repository.version(scope);
    const run = await this.repository.run(scope, id);
    return { ...run, lines: await this.repository.runLines(scope, id) };
  }

  compute(
    scope: PayrollScope,
    periodId: string,
    key: string,
    input: { ruleSetId: string; inputBatchId: string },
  ) {
    return this.repository.write(
      scope,
      'hr.payroll.runs.compute',
      key,
      { periodId, ...input },
      201,
      async (client, versionId) => {
        requireOpen(
          await this.repository.period(scope, periodId, client, true),
        );
        const ruleSet = await this.repository.ruleSet(
          scope,
          input.ruleSetId,
          client,
        );
        if (ruleSet.status !== 'approved')
          payrollConflict(
            'PAYROLL_RULE_SET_NOT_APPROVED',
            'Only approved rule sets can be used.',
          );
        const batch = await this.repository.batch(
          scope,
          periodId,
          input.inputBatchId,
          client,
        );
        const lines = (
          await this.repository.batchLines(scope, batch.id, client)
        ).map((line) => ({
          employeeRecordId: line.employeeRecordId,
          employeeCode: line.employeeCode,
          fullName: line.fullName,
          membershipId: line.membershipId,
          ...computeLine(ruleSet, line.values),
        }));
        const run = await this.repository.insertRun(client, scope, versionId, {
          periodId,
          ruleSetId: ruleSet.id,
          inputBatchId: batch.id,
          inputHash: sha256([ruleSet.id, ruleSet.components, batch.checksum]),
          lines,
        });
        return run;
      },
    );
  }

  submit(
    scope: PayrollScope,
    id: string,
    key: string,
    expectedVersion: number,
  ) {
    return this.repository.write(
      scope,
      'hr.payroll.runs.submit',
      key,
      { id, expectedVersion },
      200,
      async (client) => {
        const run = await this.repository.run(scope, id, client, true);
        if (run.status !== 'draft')
          payrollConflict('PAYROLL_RUN_STATUS_INVALID');
        if (run.blockedCount > 0)
          payrollConflict(
            'PAYROLL_RUN_HAS_BLOCKED_LINES',
            'Resolve blocked lines before submitting.',
          );
        return this.repository.transitionRun(
          client,
          scope,
          id,
          expectedVersion,
          'draft',
          'submitted',
        );
      },
    );
  }

  approve(
    scope: PayrollScope,
    id: string,
    key: string,
    expectedVersion: number,
  ) {
    return this.repository.write(
      scope,
      'hr.payroll.runs.approve',
      key,
      { id, expectedVersion },
      200,
      async (client) => {
        const run = await this.repository.run(scope, id, client, true);
        this.assertDecidable(scope, run);
        requireOpen(
          await this.repository.period(scope, run.periodId, client, true),
        );
        const approved = await this.repository.transitionRun(
          client,
          scope,
          id,
          expectedVersion,
          'submitted',
          'approved',
        );
        await this.repository.closePeriod(client, scope, run.periodId, id);
        return approved;
      },
    );
  }

  reject(
    scope: PayrollScope,
    id: string,
    key: string,
    input: { expectedVersion: number; reason: string },
  ) {
    return this.repository.write(
      scope,
      'hr.payroll.runs.reject',
      key,
      { id, ...input },
      200,
      async (client) => {
        const run = await this.repository.run(scope, id, client, true);
        this.assertDecidable(scope, run);
        return this.repository.transitionRun(
          client,
          scope,
          id,
          input.expectedVersion,
          'submitted',
          'rejected',
          input.reason,
        );
      },
    );
  }

  // ---------- access ----------

  async access(scope: PayrollScope, permissions: readonly string[]) {
    await this.repository.version(scope);
    return {
      membershipId: scope.membershipId,
      permissions: permissions
        .filter((p) => p.startsWith('hr.payroll.'))
        .sort(),
    };
  }

  async members(scope: PayrollScope) {
    await this.repository.version(scope);
    return { items: await this.repository.appMembers(scope) };
  }

  // ---------- payslips ----------

  async myPayslips(scope: PayrollScope) {
    await this.repository.version(scope);
    return { items: await this.repository.myPayslips(scope) };
  }

  private assertDecidable(
    scope: PayrollScope,
    run: Awaited<ReturnType<PayrollRepository['run']>>,
  ): void {
    if (run.status !== 'submitted')
      payrollConflict('PAYROLL_RUN_STATUS_INVALID');
    if (
      run.createdByMembershipId === scope.membershipId ||
      run.submittedByMembershipId === scope.membershipId
    )
      payrollForbidden(
        'PAYROLL_SELF_APPROVAL',
        'The author or submitter cannot decide this run.',
      );
  }

  private async requireMembers(
    client: PoolClient,
    scope: PayrollScope,
    lines: readonly { membershipId: string | null }[],
  ): Promise<void> {
    const ids = [
      ...new Set(
        lines.map((l) => l.membershipId).filter((id): id is string => !!id),
      ),
    ];
    if (ids.length === 0) return;
    const result = await client.query(
      `SELECT id FROM tenant_memberships
       WHERE tenant_id = $1 AND id = ANY($2::uuid[]) AND status = 'active'`,
      [scope.tenantId, ids],
    );
    if (result.rowCount !== ids.length)
      payrollConflict(
        'PAYROLL_MEMBERSHIP_INVALID',
        'A linked account is not an active member of this tenant.',
      );
  }
}
