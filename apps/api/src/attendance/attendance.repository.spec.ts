import { AttendanceRepository } from './attendance.repository';
import type { Pool } from 'pg';

describe('AttendanceRepository period boundary', () => {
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
