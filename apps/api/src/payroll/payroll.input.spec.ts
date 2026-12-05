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

import { BadRequestException } from '@nestjs/common';
import {
  inputBatchInput,
  periodInput,
  rejectInput,
  ruleSetInput,
} from './payroll.input';
import { batchChecksum } from './payroll.service';

const id = '11111111-1111-4111-8111-111111111111';
const id2 = '22222222-2222-4222-8222-222222222222';
const component = {
  code: 'pay',
  name: 'Lương',
  kind: 'earning',
  formula: 'base_salary',
  rounding: 0,
};

describe('payroll input', () => {
  it('accepts a valid rule set and reports formula errors with a reason', () => {
    expect(
      ruleSetInput({
        code: 'R1',
        name: 'MẪU THỬ',
        inputs: ['base_salary'],
        components: [component],
      }).components[0].rounding,
    ).toBe(0);
    expect(() =>
      ruleSetInput({
        code: 'R1',
        name: 'MẪU THỬ',
        inputs: [],
        components: [component],
      }),
    ).toThrow(BadRequestException);
    expect(() =>
      ruleSetInput({
        code: 'R1',
        name: 'MẪU THỬ',
        inputs: ['base_salary'],
        components: [{ ...component, kind: 'tax' }],
      }),
    ).toThrow(BadRequestException);
  });

  it('validates periods and rejections', () => {
    expect(() =>
      periodInput({
        code: 'P',
        name: 'P',
        startDate: '2026-12-31',
        endDate: '2026-12-01',
      }),
    ).toThrow(BadRequestException);
    expect(() => rejectInput({ expectedVersion: 1, reason: ' ' })).toThrow(
      BadRequestException,
    );
  });

  it('only accepts manual batches with decimal string values', () => {
    const line = {
      employeeRecordId: id,
      employeeCode: 'NV',
      fullName: 'MẪU THỬ',
      values: { base_salary: '1000.5' },
    };
    expect(
      inputBatchInput({ sourceType: 'manual', lines: [line] }).lines,
    ).toHaveLength(1);
    for (const body of [
      { sourceType: 'attendance_snapshot', lines: [line] },
      {
        sourceType: 'manual',
        lines: [{ ...line, values: { base_salary: 1000 } }],
      },
      {
        sourceType: 'manual',
        lines: [{ ...line, values: { base_salary: '1e6' } }],
      },
      { sourceType: 'manual', lines: [line, line] },
      { sourceType: 'manual', lines: [] },
    ])
      expect(() => inputBatchInput(body)).toThrow(BadRequestException);
  });

  it('computes an order-independent checksum', () => {
    const a = {
      employeeRecordId: id,
      employeeCode: 'A',
      fullName: 'A',
      membershipId: null,
      values: { x: '1', y: '2' },
    };
    const b = {
      employeeRecordId: id2,
      employeeCode: 'B',
      fullName: 'B',
      membershipId: null,
      values: { y: '2', x: '1' },
    };
    expect(batchChecksum([a, b])).toBe(
      batchChecksum([b, { ...a, values: { y: '2', x: '1' } }]),
    );
    expect(batchChecksum([a])).not.toBe(
      batchChecksum([{ ...a, values: { x: '1', y: '3' } }]),
    );
  });
});
