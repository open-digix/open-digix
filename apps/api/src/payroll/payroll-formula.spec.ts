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
  computeLine,
  evaluate,
  formatDecimal,
  parseDecimal,
  parseFormula,
  PayrollFormulaError,
  validateRuleDefinition,
  type PayrollRuleDefinition,
} from './payroll-formula';

// Synthetic demo rule ("MẪU THỬ"), not a real tax or insurance formula.
const demo: PayrollRuleDefinition = {
  inputs: ['base_salary', 'work_days', 'standard_days', 'ot_hours', 'advance'],
  components: [
    {
      code: 'salary_by_days',
      name: 'Lương theo công',
      kind: 'earning',
      formula: 'base_salary * work_days / standard_days',
      rounding: 0,
    },
    {
      code: 'ot_pay',
      name: 'Làm thêm',
      kind: 'earning',
      formula: 'base_salary / standard_days / 8 * 1.5 * ot_hours',
      rounding: 0,
    },
    {
      code: 'advance_deduct',
      name: 'Trừ tạm ứng',
      kind: 'deduction',
      formula: 'min(advance, salary_by_days + ot_pay)',
      rounding: 0,
    },
    {
      code: 'hourly_rate',
      name: 'Đơn giá giờ',
      kind: 'info',
      formula: 'round(base_salary / standard_days / 8, 2)',
      rounding: 2,
    },
  ],
};

const value = (source: string, vars: Record<string, string> = {}) =>
  formatDecimal(
    evaluate(
      parseFormula(source),
      new Map(Object.entries(vars).map(([k, v]) => [k, parseDecimal(v)])),
    ),
    6,
  );

describe('payroll formula engine', () => {
  it('uses exact decimals and operator precedence', () => {
    expect(value('0.1 + 0.2')).toBe('0.300000');
    expect(value('2 + 3 * 4')).toBe('14.000000');
    expect(value('(2 + 3) * 4')).toBe('20.000000');
    expect(value('-2.5 * 3 + 1 / 3')).toBe('-7.166667');
    expect(value('max(a, b, 3)', { a: '1', b: '7.5' })).toBe('7.500000');
    expect(value('round(2.5, 0) + round(-2.5, 0)')).toBe('0.000000');
    expect(value('round(1.005, 2)')).toBe('1.010000');
  });

  it.each([
    ['1 +', 'FORMULA_SYNTAX'],
    ['process.exit(1)', 'FORMULA_SYNTAX'],
    ['constructor', 'MISSING_INPUT'],
    ['eval(1, 2)', 'UNKNOWN_IDENTIFIER'],
    ['round(1, x)', 'FORMULA_SYNTAX'],
    ['1 / 0', 'DIVISION_BY_ZERO'],
    ['a["b"]', 'FORMULA_SYNTAX'],
    ['('.repeat(40) + '1' + ')'.repeat(40), 'FORMULA_TOO_COMPLEX'],
  ])('rejects %s', (source, code) => {
    expect(() => value(source)).toThrow(
      expect.objectContaining({ code }) as PayrollFormulaError,
    );
  });

  it('validates references, order and reserved names', () => {
    expect(() => validateRuleDefinition(demo)).not.toThrow();
    expect(() =>
      validateRuleDefinition({
        inputs: ['a'],
        components: [
          { code: 'x', name: 'X', kind: 'earning', formula: 'y', rounding: 0 },
          { code: 'y', name: 'Y', kind: 'earning', formula: 'a', rounding: 0 },
        ],
      }),
    ).toThrow(PayrollFormulaError);
    expect(() =>
      validateRuleDefinition({
        inputs: ['net'],
        components: [
          {
            code: 'x',
            name: 'X',
            kind: 'earning',
            formula: 'net',
            rounding: 0,
          },
        ],
      }),
    ).toThrow(PayrollFormulaError);
  });

  it('computes a golden line deterministically', () => {
    const input = {
      base_salary: '10000000',
      work_days: '21.5',
      standard_days: '22',
      ot_hours: '4',
      advance: '1000000',
    };
    const line = computeLine(demo, input);
    expect(line).toEqual({
      status: 'ok',
      errorCode: null,
      components: [
        {
          code: 'salary_by_days',
          name: 'Lương theo công',
          kind: 'earning',
          amount: '9772727',
        },
        { code: 'ot_pay', name: 'Làm thêm', kind: 'earning', amount: '340909' },
        {
          code: 'advance_deduct',
          name: 'Trừ tạm ứng',
          kind: 'deduction',
          amount: '1000000',
        },
        {
          code: 'hourly_rate',
          name: 'Đơn giá giờ',
          kind: 'info',
          amount: '56818.18',
        },
      ],
      gross: '10113636.0000',
      deductions: '1000000.0000',
      net: '9113636.0000',
    });
    expect(computeLine(demo, input)).toEqual(line);
  });

  it('blocks a line with missing input instead of using zero', () => {
    const line = computeLine(demo, {
      base_salary: '10000000',
      work_days: '20',
      standard_days: '22',
      advance: '0',
    });
    expect(line).toMatchObject({
      status: 'blocked',
      errorCode: 'MISSING_INPUT',
      gross: null,
      net: null,
    });
  });
});
