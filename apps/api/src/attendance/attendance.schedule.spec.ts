import { scheduleOccurrences } from './attendance.schedule';

const template = {
  name: 'Ca hành chính',
  startsAt: '08:00',
  endsAt: '17:00',
  timeZone: 'Asia/Ho_Chi_Minh' as const,
};

describe('scheduleOccurrences', () => {
  it('creates separate weekday shifts rather than one month-long shift', () => {
    const result = scheduleOccurrences(template, {
      fromDate: '2026-12-01',
      toDate: '2026-12-07',
      weekdays: [1, 2, 3, 4, 5],
      excludedDates: ['2026-12-03'],
    });
    expect(result).toHaveLength(4);
    expect(result[0]).toEqual({
      startsAt: '2026-12-01T01:00:00.000Z',
      endsAt: '2026-12-01T10:00:00.000Z',
    });
    expect(result.at(-1)?.startsAt).toBe('2026-12-07T01:00:00.000Z');
  });

  it('keeps an overnight shift on its start date', () => {
    expect(
      scheduleOccurrences(
        { ...template, startsAt: '22:00', endsAt: '06:00' },
        {
          fromDate: '2026-12-01',
          toDate: '2026-12-01',
          weekdays: [2],
          excludedDates: [],
        },
      ),
    ).toEqual([
      {
        startsAt: '2026-12-01T15:00:00.000Z',
        endsAt: '2026-12-01T23:00:00.000Z',
      },
    ]);
  });

  it('rejects invalid dates and unbounded ranges', () => {
    const input = {
      fromDate: '2026-12-01',
      toDate: '2026-12-31',
      weekdays: [1, 2, 3, 4, 5],
      excludedDates: [],
    };
    expect(() =>
      scheduleOccurrences(template, { ...input, fromDate: '2026-02-30' }),
    ).toThrow();
    expect(() =>
      scheduleOccurrences(template, { ...input, toDate: '2027-03-01' }),
    ).toThrow();
    expect(() =>
      scheduleOccurrences(template, { ...input, weekdays: [] }),
    ).toThrow();
  });

  it('validates an optional break without subtracting it from observed time', () => {
    expect(() =>
      scheduleOccurrences(
        {
          ...template,
          breakStartsAt: '12:00',
          breakEndsAt: '13:00',
        },
        {
          fromDate: '2026-12-01',
          toDate: '2026-12-01',
          weekdays: [2],
          excludedDates: [],
        },
      ),
    ).not.toThrow();
    expect(() =>
      scheduleOccurrences(
        {
          ...template,
          breakStartsAt: '17:30',
          breakEndsAt: '18:00',
        },
        {
          fromDate: '2026-12-01',
          toDate: '2026-12-01',
          weekdays: [2],
          excludedDates: [],
        },
      ),
    ).toThrow();
  });
});
