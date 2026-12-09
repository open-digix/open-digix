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

import { AttendanceRepository } from './attendance.repository';
import type { Pool } from 'pg';

describe('AttendanceRepository period boundary', () => {
  it('paginates ordered assignments without a 1000-row silent cutoff', async () => {
    const query = jest.fn().mockResolvedValue({ rows: [] });
    const repository = new AttendanceRepository({ query } as unknown as Pool);
    await expect(
      repository.periodAssignmentPage(
        { tenantId: 'tenant-a', applicationId: 'app-a' },
        '2026-12-01T00:00:00Z',
        '2027-01-01T00:00:00Z',
        25,
        1000,
      ),
    ).resolves.toEqual({ items: [], hasMore: false });
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('ORDER BY a.starts_at, a.id LIMIT $5 OFFSET $6'),
      expect.arrayContaining([26, 1000]),
    );
  });
  it('reads each timesheet line from scoped source rows with boundary-aware punches', async () => {
    const query = jest.fn().mockResolvedValue({ rows: [] });
    const repository = new AttendanceRepository({ query } as unknown as Pool);
    await expect(
      repository.assignmentEvidence(
        { tenantId: 'tenant-a', applicationId: 'app-a' },
        {
          id: 'assignment-a',
          shiftId: 'shift-a',
          employee: {
            tenantId: 'tenant-a',
            sourceAppId: 'hr-a',
            employeeId: 'person-a',
          },
          startsAt: '2026-12-06T01:00:00Z',
          endsAt: '2026-12-06T09:00:00Z',
        },
      ),
    ).resolves.toMatchObject({
      complete: true,
      events: [],
      requests: [],
      adjustments: [],
    });
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("event_at = $5 AND kind='in'"),
      expect.arrayContaining(['tenant-a', 'app-a', 'hr-a', 'person-a']),
    );
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('assignment_id=$3'),
      ['tenant-a', 'app-a', 'assignment-a'],
    );
  });
  it('inserts correction evidence only for the approved request and matching employee assignment', async () => {
    const query = jest.fn().mockResolvedValue({ rows: [] });
    const repository = new AttendanceRepository({ query } as unknown as Pool);
    const client = { query } as unknown as Parameters<
      typeof repository.createAdjustment
    >[0];
    await expect(
      repository.createAdjustment(client, {
        tenantId: 'tenant-a',
        applicationId: 'app-a',
        actorMembershipId: 'manager-a',
        requestId: 'request-a',
        requestVersion: 3,
        assignmentId: 'assignment-a',
        kind: 'out',
        eventAt: '2026-12-09T09:00:00.000Z',
        evidence: 'Verified exit log',
        reason: 'Missing checkout evidence',
      }),
    ).resolves.toBeNull();
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("r.type='correction' AND r.status='approved'"),
      expect.arrayContaining([
        'tenant-a',
        'app-a',
        'request-a',
        3,
        'assignment-a',
      ]),
    );
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining(
        'a.source_application_id=r.source_application_id',
      ),
      expect.anything(),
    );
  });
  it('loads one event only within the tenant and attendance app', async () => {
    const query = jest.fn().mockResolvedValue({ rows: [] });
    const repository = new AttendanceRepository({ query } as unknown as Pool);
    await expect(
      repository.getEvent(
        { tenantId: 'tenant-a', applicationId: 'app-a' },
        'event-a',
      ),
    ).resolves.toBeNull();
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('tenant_id=$1 AND application_id=$2 AND id=$3'),
      ['tenant-a', 'app-a', 'event-a'],
    );
  });
  it('pages only requests owned by or assigned to the caller', async () => {
    const ids = [
      'd1128714-d507-4219-a625-71babf870239',
      'd1128714-d507-4219-a625-71babf870240',
    ];
    const rows = ids.map((id) => ({
      id,
      tenant_id: 'tenant-a',
      source_application_id: 'hr-a',
      employee_id: 'employee-a',
      type: 'leave',
      status: 'submitted',
      starts_at: new Date('2026-12-09T08:00:00.000Z'),
      ends_at: new Date('2026-12-09T09:00:00.000Z'),
      created_by_membership_id: 'member-a',
      approver_membership_id: 'manager-a',
      decided_by_membership_id: null,
      lock_version: 2,
      reason: 'Personal',
      decision_reason: null,
      decided_at: null,
    }));
    const query = jest.fn().mockResolvedValue({ rows });
    const repository = new AttendanceRepository({ query } as unknown as Pool);
    const page = await repository.requestPage(
      { tenantId: 'tenant-a', applicationId: 'app-a' },
      'member-a',
      {
        from: '2026-12-01T00:00:00.000Z',
        to: '2027-01-01T00:00:00.000Z',
        limit: 1,
        cursor: null,
        status: 'submitted',
      },
    );
    expect(page.items).toHaveLength(1);
    expect(page.nextCursor).toBe(
      Buffer.from(
        JSON.stringify(['2026-12-09T08:00:00.000Z', ids[0]]),
      ).toString('base64url'),
    );
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining(
        '(created_by_membership_id=$3 OR approver_membership_id=$3)',
      ),
      [
        'tenant-a',
        'app-a',
        'member-a',
        '2026-12-01T00:00:00.000Z',
        '2027-01-01T00:00:00.000Z',
        'submitted',
        null,
        null,
        null,
        2,
      ],
    );
  });
  it('returns a keyset cursor from the last visible event and scopes every page', async () => {
    const ids = [
      'd1128714-d507-4219-a625-71babf870239',
      'd1128714-d507-4219-a625-71babf870240',
    ];
    const rows = ids.map((id) => ({
      id,
      tenant_id: 'tenant-a',
      source_application_id: 'hr-a',
      employee_id: 'employee-a',
      kind: 'in',
      source: 'web',
      source_key: id,
      event_at: new Date('2026-12-09T08:00:00.000Z'),
      received_at: new Date('2026-12-09T08:00:01.000Z'),
    }));
    const query = jest.fn().mockResolvedValue({ rows });
    const repository = new AttendanceRepository({ query } as unknown as Pool);
    const page = await repository.eventPage(
      { tenantId: 'tenant-a', applicationId: 'app-a' },
      {
        from: '2026-12-01T00:00:00.000Z',
        to: '2027-01-01T00:00:00.000Z',
        limit: 1,
        cursor: null,
        employee: {
          tenantId: 'tenant-a',
          sourceAppId: 'hr-a',
          employeeId: 'employee-a',
        },
      },
    );
    expect(page.items).toHaveLength(1);
    expect(page.nextCursor).toBe(
      Buffer.from(
        JSON.stringify(['2026-12-09T08:00:00.000Z', ids[0]]),
      ).toString('base64url'),
    );
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('AND event_at >= $3 AND event_at < $4'),
      [
        'tenant-a',
        'app-a',
        '2026-12-01T00:00:00.000Z',
        '2027-01-01T00:00:00.000Z',
        null,
        null,
        null,
        'hr-a',
        'employee-a',
        2,
      ],
    );
  });
  it('selects shifts that start inside the period, optionally for one employee', async () => {
    const query = jest.fn().mockResolvedValue({ rows: [] });
    const repository = new AttendanceRepository({ query } as unknown as Pool);
    const scope = { tenantId: 'tenant-a', applicationId: 'app-a' };
    await repository.periodAssignments(
      scope,
      '2026-11-30T17:00:00.000Z',
      '2026-12-31T17:00:00.000Z',
    );
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('AND a.starts_at >= $3 AND a.starts_at < $4'),
      [
        'tenant-a',
        'app-a',
        '2026-11-30T17:00:00.000Z',
        '2026-12-31T17:00:00.000Z',
        null,
        null,
      ],
    );
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining(
        'CASE WHEN daily.single_assignment THEN s.local_start_date',
      ),
      expect.anything(),
    );
    await repository.periodAssignments(
      scope,
      '2026-11-30T17:00:00.000Z',
      '2026-12-31T17:00:00.000Z',
      undefined,
      { sourceAppId: 'hr-a', employeeId: 'employee-a' },
    );
    expect(query).toHaveBeenLastCalledWith(
      expect.stringContaining(
        'a.source_application_id=$5 AND a.employee_id=$6',
      ),
      expect.arrayContaining(['hr-a', 'employee-a']),
    );
  });
  it('includes start check-in and end check-out without leaking the prior period checkout', async () => {
    const query = jest.fn().mockResolvedValue({ rows: [] });
    const repository = new AttendanceRepository({ query } as unknown as Pool);
    const scope = { tenantId: 'tenant-a', applicationId: 'app-a' };
    const from = '2026-12-01T00:00:00.000Z';
    const to = '2027-01-01T00:00:00.000Z';

    await repository.events(scope, from, to);

    expect(query).toHaveBeenCalledWith(
      expect.stringContaining(
        "(event_at > $3 OR (event_at = $3 AND kind = 'in'))",
      ),
      ['tenant-a', 'app-a', from, to],
    );
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining(
        "(event_at < $4 OR (event_at = $4 AND kind = 'out'))",
      ),
      ['tenant-a', 'app-a', from, to],
    );
  });

  it('lists only submitted requests assigned to the current approver', async () => {
    const query = jest.fn().mockResolvedValue({ rows: [] });
    const repository = new AttendanceRepository({ query } as unknown as Pool);

    await repository.approvalInbox(
      { tenantId: 'tenant-a', applicationId: 'attendance-a' },
      'approver-a',
    );

    expect(query).toHaveBeenCalledWith(
      expect.stringContaining(
        "approver_membership_id=$3 AND status='submitted'",
      ),
      ['tenant-a', 'attendance-a', 'approver-a'],
    );
  });
});
