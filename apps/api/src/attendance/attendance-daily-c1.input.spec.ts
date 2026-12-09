import { UnprocessableEntityException } from '@nestjs/common';
import { calendarBody, editBody, selection } from './attendance-daily.input';

const tenant = '9c9ae624-7534-4f08-9b41-e000eeac6cb3';
const base = {
  templateId: 'ef4a6f42-4191-4242-a282-70e16d857906',
  employees: [
    {
      sourceAppId: '9028db36-9e4d-4e1b-907b-94b4ce8fc2db',
      employeeId: '9028db36-9e4d-4e1b-907b-94b4ce8fc2dc',
    },
  ],
  fromDate: '2028-02-29',
  toDate: '2028-02-29',
  weekdays: [2],
  excludedDates: [],
};

describe('C1 scheduling inputs', () => {
  it('accepts a team and explicit holiday exception with a reason', () => {
    expect(
      selection(
        {
          ...base,
          teamId: 'dept-1',
          holidayOverrides: [{ date: '2028-02-29', reason: 'On-call cover' }],
        },
        tenant,
      ),
    ).toMatchObject({ teamId: 'dept-1' });
  });

  it.each([
    [{ ...base, holidayOverrides: [{ date: '2028-02-30', reason: 'Bad' }] }],
    [{ ...base, holidayOverrides: [{ date: '2028-02-29', reason: '' }] }],
    [
      {
        ...base,
        holidayOverrides: [{ date: '2028-03-01', reason: 'Outside' }],
      },
    ],
    [{ ...base, teamId: '' }],
  ])('rejects malformed holiday or team selection', (body) => {
    expect(() => selection(body, tenant)).toThrow(UnprocessableEntityException);
  });

  it('requires a token, version, and reason for edit; calendar days are valid', () => {
    expect(() =>
      editBody({
        expectedVersion: 1,
        startsAt: '21:00',
        endsAt: '05:00',
        reason: 'Move',
        previewToken: 'a'.repeat(64),
      }),
    ).not.toThrow();
    expect(() =>
      editBody({ expectedVersion: 1, startsAt: '21:00', endsAt: '05:00' }),
    ).toThrow(UnprocessableEntityException);
    expect(() =>
      calendarBody({
        effectiveFrom: '2028-02-29',
        days: [{ date: '2028-02-30', kind: 'holiday' }],
      }),
    ).toThrow(UnprocessableEntityException);
  });
});
