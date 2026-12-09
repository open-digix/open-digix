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
import { ConflictException, ForbiddenException } from '@nestjs/common';
import { Pool } from 'pg';
import { getDatabaseConfig } from '../database/database.config';
import { migrateDatabase } from '../database/migration-runner';
import { inputBatchInput, periodInput, ruleSetInput } from './payroll.input';
import { PayrollRepository, type PayrollScope } from './payroll.repository';
import { PayrollService } from './payroll.service';
import type { PayrollSourcePort, PayrollSourceResult } from './payroll-sources';

const integration = process.env.PAYROLL_TEST_DB ? describe : describe.skip;

// Synthetic data only ("MẪU THỬ").
integration('Payroll PostgreSQL integration (isolated database)', () => {
  let pool: Pool;
  let service: PayrollService;
  let tenant: string;
  let app: string;
  let otherApp: string;
  let maker: PayrollScope;
  let checker: PayrollScope;
  let staff: PayrollScope;
  let source: PayrollSourceResult = {
    status: 'blocked_source',
    reason: 'not_connected',
  };

  const rules = ruleSetInput({
    code: 'LUONG-MAU-THU',
    name: 'Quy tắc MẪU THỬ',
    inputs: ['base_salary', 'work_days', 'standard_days'],
    components: [
      {
        code: 'salary_by_days',
        name: 'Lương theo công',
        kind: 'earning',
        formula: 'base_salary * work_days / standard_days',
        rounding: 0,
      },
      {
        code: 'advance',
        name: 'Tạm ứng',
        kind: 'deduction',
        formula: 'min(1000000, salary_by_days)',
        rounding: 0,
      },
    ],
  });

  async function member(id: string) {
    const user = randomUUID();
    await pool.query(
      `INSERT INTO identity_users (id, identity_issuer, identity_subject, display_name)
       VALUES ($1, 'https://verification.invalid', $2, 'MẪU THỬ')`,
      [user, `payroll-${user}`],
    );
    await pool.query(
      'INSERT INTO tenant_memberships (id, tenant_id, user_id) VALUES ($1, $2, $3)',
      [id, tenant, user],
    );
  }

  beforeAll(async () => {
    pool = new Pool({
      ...getDatabaseConfig(),
      database: process.env.PAYROLL_TEST_DB,
    });
    await migrateDatabase(pool);
    tenant = randomUUID();
    app = randomUUID();
    otherApp = randomUUID();
    const ids = [randomUUID(), randomUUID(), randomUUID()];
    await pool.query(
      'INSERT INTO tenants (id, slug, name) VALUES ($1, $2, $3)',
      [tenant, `payroll-${tenant}`, 'Tiền lương MẪU THỬ'],
    );
    for (const id of ids) await member(id);
    await pool.query(
      `INSERT INTO applications (id, tenant_id, app_key, name, status)
       VALUES ($1, $3, 'payroll_app', 'Tiền lương MẪU THỬ', 'active'),
              ($2, $3, 'other_app', 'Khác MẪU THỬ', 'active')`,
      [app, otherApp, tenant],
    );
    for (const [appId, features] of [
      [app, [{ id: 'hr.payroll', version: 1 }]],
      [otherApp, []],
    ] as const) {
      await pool.query(
        `INSERT INTO application_versions (id, tenant_id, application_id, version,
          schema_version, status, definition, definition_checksum, created_by_membership_id)
         VALUES ($1, $2, $3, 1, '2.5', 'published', $4::jsonb, $5, $6)`,
        [
          randomUUID(),
          tenant,
          appId,
          JSON.stringify({ features }),
          'a'.repeat(64),
          ids[0],
        ],
      );
    }
    maker = { tenantId: tenant, appId: app, membershipId: ids[0] };
    checker = { ...maker, membershipId: ids[1] };
    staff = { ...maker, membershipId: ids[2] };
    const port: PayrollSourcePort = { load: () => Promise.resolve(source) };
    service = new PayrollService(new PayrollRepository(pool), port);
  });

  afterAll(async () => {
    await pool?.end();
  });

  it('runs rules → period → inputs → compute → submit → approve → payslip', async () => {
    const draftRules = await service.createRuleSet(maker, 'rules-1', rules);
    expect(draftRules).toMatchObject({ revision: 1, status: 'draft' });
    await expect(
      service.approveRuleSet(maker, draftRules.id, 'approve-own'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    const approvedRules = await service.approveRuleSet(
      checker,
      draftRules.id,
      'approve-1',
    );
    expect(approvedRules.status).toBe('approved');
    expect(
      (await service.createRuleSet(maker, 'rules-2', rules)).revision,
    ).toBe(2);

    const period = await service.createPeriod(
      maker,
      'period-1',
      periodInput({
        code: '2026-12',
        name: 'Tháng 12/2026 MẪU THỬ',
        startDate: '2026-12-01',
        endDate: '2026-12-31',
      }),
    );
    await expect(
      service.createPeriod(
        maker,
        'period-dup',
        periodInput({
          code: '2026-12',
          name: 'Trùng',
          startDate: '2026-12-01',
          endDate: '2026-12-31',
        }),
      ),
    ).rejects.toBeInstanceOf(ConflictException);

    const a = randomUUID();
    const b = randomUUID();
    const incomplete = await service.importManual(
      maker,
      period.id,
      'input-1',
      inputBatchInput({
        sourceType: 'manual',
        sourceRef: 'bang-tay-mau-thu',
        lines: [
          {
            employeeRecordId: a,
            employeeCode: 'NV-01',
            fullName: 'Nhân viên MẪU THỬ 1',
            membershipId: staff.membershipId,
            values: {
              base_salary: '10000000',
              work_days: '21.5',
              standard_days: '22',
            },
          },
          {
            employeeRecordId: b,
            employeeCode: 'NV-02',
            fullName: 'Nhân viên MẪU THỬ 2',
            values: { base_salary: '8000000', standard_days: '22' },
          },
        ],
      }),
    );
    expect(incomplete.lineCount).toBe(2);

    // Missing input blocks the line and the submission, never computes 0.
    const blocked = await service.compute(maker, period.id, 'run-1', {
      ruleSetId: approvedRules.id,
      inputBatchId: incomplete.id,
    });
    expect(blocked).toMatchObject({
      runNo: 1,
      blockedCount: 1,
      totalGross: '9772727.0000',
    });
    const blockedLine = (await service.run(maker, blocked.id)).lines.find(
      (line) => line.employeeRecordId === b,
    );
    expect(blockedLine).toMatchObject({
      status: 'blocked',
      errorCode: 'MISSING_INPUT',
      net: null,
    });
    await expect(
      service.submit(maker, blocked.id, 'submit-blocked', blocked.version),
    ).rejects.toBeInstanceOf(ConflictException);

    // Unapproved rule sets cannot be used.
    const draft2 = (await service.listRuleSets(maker)).items.find(
      (r) => r.revision === 2,
    )!;
    await expect(
      service.compute(maker, period.id, 'run-draft-rules', {
        ruleSetId: draft2.id,
        inputBatchId: incomplete.id,
      }),
    ).rejects.toBeInstanceOf(ConflictException);

    const complete = await service.importManual(
      maker,
      period.id,
      'input-2',
      inputBatchInput({
        sourceType: 'manual',
        lines: [
          {
            employeeRecordId: a,
            employeeCode: 'NV-01',
            fullName: 'Nhân viên MẪU THỬ 1',
            membershipId: staff.membershipId,
            values: {
              base_salary: '10000000',
              work_days: '21.5',
              standard_days: '22',
            },
          },
          {
            employeeRecordId: b,
            employeeCode: 'NV-02',
            fullName: 'Nhân viên MẪU THỬ 2',
            values: {
              base_salary: '8000000',
              work_days: '22',
              standard_days: '22',
            },
          },
        ],
      }),
    );
    const run = await service.compute(maker, period.id, 'run-2', {
      ruleSetId: approvedRules.id,
      inputBatchId: complete.id,
    });
    expect(run).toMatchObject({
      runNo: 2,
      blockedCount: 0,
      totalGross: '17772727.0000',
      totalDeductions: '2000000.0000',
      totalNet: '15772727.0000',
    });
    // Same idempotency key replays; recomputing the same input gives the same totals.
    expect(
      (
        await service.compute(maker, period.id, 'run-2', {
          ruleSetId: approvedRules.id,
          inputBatchId: complete.id,
        })
      ).id,
    ).toBe(run.id);
    const again = await service.compute(maker, period.id, 'run-3', {
      ruleSetId: approvedRules.id,
      inputBatchId: complete.id,
    });
    expect(again).toMatchObject({
      runNo: 3,
      inputHash: run.inputHash,
      totalNet: run.totalNet,
    });
    expect((await service.run(maker, run.id)).status).toBe('superseded');

    const submitted = await service.submit(
      maker,
      again.id,
      'submit-1',
      again.version,
    );
    expect(submitted.status).toBe('submitted');
    await expect(
      service.approve(maker, again.id, 'approve-self', submitted.version),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.approve(
        checker,
        again.id,
        'approve-stale',
        submitted.version - 1,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    const approved = await service.approve(
      checker,
      again.id,
      'approve-run',
      submitted.version,
    );
    expect(approved).toMatchObject({
      status: 'approved',
      decidedByMembershipId: checker.membershipId,
    });

    // The period is closed: no more inputs or runs.
    const closed = await service.period(maker, period.id);
    expect(closed).toMatchObject({ status: 'closed', closedRunId: again.id });
    await expect(
      service.compute(maker, period.id, 'run-after-close', {
        ruleSetId: approvedRules.id,
        inputBatchId: complete.id,
      }),
    ).rejects.toBeInstanceOf(ConflictException);

    // Payslips: only the linked employee sees their own line.
    const mine = await service.myPayslips(staff);
    expect(mine.items).toHaveLength(1);
    expect(mine.items[0]).toMatchObject({
      periodCode: '2026-12',
      employeeCode: 'NV-01',
      net: '8772727.0000',
    });
    expect((await service.myPayslips(checker)).items).toEqual([]);

    // Other app in the same tenant cannot read this payroll.
    await expect(
      service.period({ ...maker, appId: otherApp }, period.id),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('lists app members by display name and filters access to payroll permissions', async () => {
    const role = randomUUID();
    await pool.query(
      `INSERT INTO application_roles (id, tenant_id, application_id, code, name)
       VALUES ($1, $2, $3, 'employee', 'Nhân viên')`,
      [role, tenant, app],
    );
    await pool.query(
      `INSERT INTO app_membership_roles (tenant_id, application_id, membership_id, role_id)
       VALUES ($1, $2, $3, $4)`,
      [tenant, app, staff.membershipId, role],
    );
    expect((await service.members(maker)).items).toEqual([
      { membershipId: staff.membershipId, displayName: 'MẪU THỬ' },
    ]);
    expect(
      await service.access(staff, ['ai.ask', 'hr.payroll.payslips.read']),
    ).toEqual({
      membershipId: staff.membershipId,
      permissions: ['hr.payroll.payslips.read'],
    });
  });

  it('rejects with a reason and keeps source batches blocked until connected', async () => {
    const period = await service.createPeriod(
      maker,
      'period-2',
      periodInput({
        code: '2027-01',
        name: 'Tháng 1/2027 MẪU THỬ',
        startDate: '2027-01-01',
        endDate: '2027-01-31',
      }),
    );
    await expect(
      service.syncFromSources(maker, period.id, 'sync-1'),
    ).rejects.toMatchObject({
      response: { error: { code: 'PAYROLL_SOURCE_BLOCKED' } },
    });
    source = {
      status: 'ok',
      sourceType: 'attendance_snapshot',
      sourceRef: 'attendance:mau-thu:snapshot:1',
      sourceRevision: '3',
      lines: [
        {
          employeeRecordId: randomUUID(),
          employeeCode: 'NV-09',
          fullName: 'MẪU THỬ 9',
          membershipId: null,
          values: {
            base_salary: '5000000',
            work_days: '20',
            standard_days: '22',
          },
        },
      ],
    };
    const batch = await service.syncFromSources(maker, period.id, 'sync-2');
    expect(batch).toMatchObject({
      sourceType: 'attendance_snapshot',
      sourceRevision: '3',
      lineCount: 1,
    });

    const ruleSet = (await service.listRuleSets(maker)).items.find(
      (r) => r.status === 'approved',
    )!;
    const run = await service.compute(maker, period.id, 'run-r', {
      ruleSetId: ruleSet.id,
      inputBatchId: batch.id,
    });
    const submitted = await service.submit(
      maker,
      run.id,
      'submit-r',
      run.version,
    );
    const rejected = await service.reject(checker, run.id, 'reject-r', {
      expectedVersion: submitted.version,
      reason: 'Sai số công MẪU THỬ',
    });
    expect(rejected).toMatchObject({
      status: 'rejected',
      decisionReason: 'Sai số công MẪU THỬ',
    });
    expect((await service.period(maker, period.id)).status).toBe('open');
  });

  it('completes an attendance batch without editing its verified source values', async () => {
    const period = await service.createPeriod(
      maker,
      'period-complete',
      periodInput({
        code: '2027-02',
        name: 'Tháng 2 MẪU THỬ',
        startDate: '2027-02-01',
        endDate: '2027-02-28',
      }),
    );
    const employeeRecordId = randomUUID();
    source = {
      status: 'ok',
      sourceType: 'attendance_snapshot',
      sourceRef: `attendance:${app}:snapshot:${randomUUID()}`,
      sourceRevision: '1',
      lines: [
        {
          employeeRecordId,
          employeeCode: 'NV-10',
          fullName: 'MẪU THỬ 10',
          membershipId: null,
          values: { observed_minutes: '2400' },
        },
      ],
    };
    const original = await service.syncFromSources(
      maker,
      period.id,
      'sync-complete',
    );
    const ruleSet = (await service.listRuleSets(maker)).items.find(
      (item) => item.status === 'approved',
    )!;
    const input = {
      sourceBatchId: original.id,
      ruleSetId: ruleSet.id,
      supplements: [
        {
          employeeRecordId,
          values: {
            base_salary: '12000000',
            work_days: '5',
            standard_days: '22',
          },
        },
      ],
    };
    const completed = await service.completeSourceBatch(
      maker,
      period.id,
      'complete-1',
      input,
    );
    expect(completed).toMatchObject({
      sourceType: 'manual',
      sourceRef: `completed-from:${original.id}`,
      sourceRevision: original.checksum,
    });
    expect(
      await service.completeSourceBatch(maker, period.id, 'complete-2', input),
    ).toEqual(completed);
    expect(
      (await service.batchLines(maker, period.id, original.id)).lines[0].values,
    ).toEqual({ observed_minutes: '2400' });
    expect(
      (await service.batchLines(maker, period.id, completed.id)).lines[0]
        .values,
    ).toEqual({ observed_minutes: '2400', ...input.supplements[0].values });
    const run = await service.compute(maker, period.id, 'compute-complete', {
      ruleSetId: ruleSet.id,
      inputBatchId: completed.id,
    });
    expect(run.blockedCount).toBe(0);
  });
});
