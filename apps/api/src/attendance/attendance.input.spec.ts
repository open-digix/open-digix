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

import { UnprocessableEntityException } from '@nestjs/common';
import {
  adjustmentBody,
  eventPageQuery,
  requestPageQuery,
  timesheetMatrixQuery,
  timesheetPageQuery,
} from './attendance.input';

const range = {
  from: '2026-12-01T00:00:00.000Z',
  to: '2027-01-01T00:00:00.000Z',
};
const eventId = 'd1128714-d507-4219-a625-71babf870239';

describe('Attendance timesheet page input', () => {
  it('bounds the server page and rejects invalid offsets', () => {
    expect(timesheetPageQuery({ limit: '25', offset: '1000' })).toEqual({
      limit: 25,
      offset: 1000,
    });
    for (const query of [
      { limit: '51' },
      { offset: '-1' },
      { offset: '1.5' },
    ]) {
      expect(() => timesheetPageQuery(query)).toThrow(
        UnprocessableEntityException,
      );
    }
  });
});

describe('Attendance event page input', () => {
  it('parses a stable event-time and ID cursor with a bounded page size', () => {
    const cursor = Buffer.from(
      JSON.stringify(['2026-12-09T08:00:00.000Z', eventId]),
    ).toString('base64url');
    expect(
      eventPageQuery({ ...range, limit: '25', source: 'web', cursor }),
    ).toEqual({
      ...range,
      limit: 25,
      source: 'web',
      cursor: { eventAt: '2026-12-09T08:00:00.000Z', id: eventId },
    });
  });

  it('rejects malformed or out-of-range cursors and oversized pages', () => {
    const outside = Buffer.from(
      JSON.stringify(['2027-01-01T00:00:00.000Z', eventId]),
    ).toString('base64url');
    for (const input of [
      { ...range, cursor: 'bad' },
      { ...range, cursor: outside },
      { ...range, limit: '101' },
      { ...range, source: 'unknown' },
    ]) {
      expect(() => eventPageQuery(input)).toThrow(UnprocessableEntityException);
    }
  });
});

describe('Attendance request page input', () => {
  it('accepts an overlapping request whose start precedes the visible range', () => {
    const cursor = Buffer.from(
      JSON.stringify(['2026-11-29T08:00:00.000Z', eventId]),
    ).toString('base64url');
    expect(
      requestPageQuery({
        ...range,
        cursor,
        status: 'submitted',
        type: 'leave',
      }),
    ).toEqual({
      ...range,
      limit: 50,
      status: 'submitted',
      type: 'leave',
      cursor: { startsAt: '2026-11-29T08:00:00.000Z', id: eventId },
    });
  });

  it('rejects a future cursor and invalid status or type filters', () => {
    const future = Buffer.from(
      JSON.stringify(['2027-01-01T00:00:00.000Z', eventId]),
    ).toString('base64url');
    for (const input of [
      { ...range, cursor: future },
      { ...range, status: 'deleted' },
      { ...range, type: 'travel' },
    ]) {
      expect(() => requestPageQuery(input)).toThrow(
        UnprocessableEntityException,
      );
    }
  });
});

describe('Attendance correction input', () => {
  const body = {
    expectedVersion: 3,
    assignmentId: eventId,
    kind: 'out',
    eventAt: '2026-12-09T09:00:00.000Z',
    evidence: 'Verified exit log',
    reason: 'Missing checkout evidence',
  };

  it('requires versioned evidence and an explicit event time', () => {
    expect(adjustmentBody(body)).toMatchObject(body);
    for (const invalid of [
      { ...body, kind: 'break' },
      { ...body, expectedVersion: 0 },
      { ...body, evidence: 'short' },
      { ...body, reason: 'short' },
      { ...body, eventAt: '2026-12-09T09:00:00' },
    ]) {
      expect(() => adjustmentBody(invalid)).toThrow();
    }
  });
});

describe('Attendance filters added for doc 03', () => {
  const ref = {
    sourceAppId: '5b0d3a4e-8a0c-4a54-9f0d-6a1f2c8e9b10',
    employeeId: 'a3c1f1de-3b6e-4bb2-9a55-0f5f2f1b7c22',
  };
  it('accepts an employee filter only as a complete UUID pair', () => {
    expect(eventPageQuery({ ...range, ...ref })).toMatchObject({
      employee: ref,
    });
    expect(eventPageQuery(range)).not.toHaveProperty('employee');
    expect(() =>
      eventPageQuery({ ...range, employeeId: ref.employeeId }),
    ).toThrow('together');
    expect(() =>
      eventPageQuery({ ...range, ...ref, employeeId: 'not-a-uuid' }),
    ).toThrow();
  });

  it('bounds the matrix employee page', () => {
    expect(timesheetMatrixQuery({})).toEqual({ limit: 20, offset: 0 });
    expect(timesheetMatrixQuery({ limit: '50', offset: '40' })).toEqual({
      limit: 50,
      offset: 40,
    });
    for (const query of [{ limit: '0' }, { limit: '51' }, { offset: '-1' }]) {
      expect(() => timesheetMatrixQuery(query)).toThrow();
    }
  });
});
