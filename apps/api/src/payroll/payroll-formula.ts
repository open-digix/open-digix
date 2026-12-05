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

/**
 * Safe payroll formula engine.
 *
 * - Fixed-point decimals on BigInt (6 fractional digits); no floating point.
 * - Whitelisted grammar only: numbers, identifiers, + - * / ( ) and the
 *   functions min, max, round(x, digits). No eval, no SQL, no property access.
 * - Rounding is half away from zero.
 * - A missing input is an error (the line is blocked), never treated as 0.
 */

export const SCALE_DIGITS = 6;
const SCALE = 10n ** BigInt(SCALE_DIGITS);
const MAX_FORMULA_LENGTH = 500;
const MAX_DEPTH = 32;
const MAX_ABS = 10n ** 18n * SCALE;
const IDENTIFIER = /^[a-z][a-z0-9_]{0,63}$/;
const DECIMAL = /^-?\d{1,18}(\.\d{1,6})?$/;

export class PayrollFormulaError extends Error {
  constructor(
    readonly code:
      | 'FORMULA_SYNTAX'
      | 'FORMULA_TOO_COMPLEX'
      | 'UNKNOWN_IDENTIFIER'
      | 'MISSING_INPUT'
      | 'DIVISION_BY_ZERO'
      | 'VALUE_OUT_OF_RANGE',
    message: string,
  ) {
    super(message);
    this.name = 'PayrollFormulaError';
  }
}

// ---------- decimals ----------

export function parseDecimal(value: string): bigint {
  if (!DECIMAL.test(value))
    throw new PayrollFormulaError('FORMULA_SYNTAX', `Invalid number ${value}`);
  const negative = value.startsWith('-');
  const [whole, fraction = ''] = (negative ? value.slice(1) : value).split('.');
  const scaled =
    BigInt(whole) * SCALE + BigInt(fraction.padEnd(SCALE_DIGITS, '0'));
  return negative ? -scaled : scaled;
}

export function isDecimalString(value: unknown): value is string {
  return typeof value === 'string' && DECIMAL.test(value);
}

function divRound(numerator: bigint, denominator: bigint): bigint {
  if (denominator === 0n)
    throw new PayrollFormulaError('DIVISION_BY_ZERO', 'Division by zero.');
  const negative = numerator < 0n !== denominator < 0n;
  const n = numerator < 0n ? -numerator : numerator;
  const d = denominator < 0n ? -denominator : denominator;
  let q = n / d;
  if ((n % d) * 2n >= d) q += 1n;
  return negative ? -q : q;
}

function checked(value: bigint): bigint {
  if (value > MAX_ABS || value < -MAX_ABS)
    throw new PayrollFormulaError('VALUE_OUT_OF_RANGE', 'Value out of range.');
  return value;
}

export function roundTo(value: bigint, digits: number): bigint {
  const factor = 10n ** BigInt(SCALE_DIGITS - digits);
  return divRound(value, factor) * factor;
}

export function formatDecimal(value: bigint, digits = 2): string {
  const rounded = roundTo(value, digits);
  const negative = rounded < 0n;
  const abs = negative ? -rounded : rounded;
  const whole = abs / SCALE;
  const fraction = (abs % SCALE)
    .toString()
    .padStart(SCALE_DIGITS, '0')
    .slice(0, digits);
  return `${negative ? '-' : ''}${whole}${digits > 0 ? `.${fraction}` : ''}`;
}

// ---------- parser ----------

type Node =
  | { type: 'num'; value: bigint }
  | { type: 'var'; name: string }
  | { type: 'neg'; arg: Node }
  | { type: 'bin'; op: '+' | '-' | '*' | '/'; left: Node; right: Node }
  | { type: 'call'; fn: 'min' | 'max' | 'round'; args: Node[] };

type Token =
  | { kind: 'num'; text: string }
  | { kind: 'id'; text: string }
  | { kind: 'op'; text: string };

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  const pattern = /\s*(?:(\d+(?:\.\d+)?)|([a-z][a-z0-9_]*)|([-+*/(),]))/y;
  let index = 0;
  while (index < source.length) {
    if (/^\s+$/.test(source.slice(index))) break;
    pattern.lastIndex = index;
    const match = pattern.exec(source);
    if (!match)
      throw new PayrollFormulaError(
        'FORMULA_SYNTAX',
        `Unexpected character at ${index + 1}.`,
      );
    if (match[1]) tokens.push({ kind: 'num', text: match[1] });
    else if (match[2]) tokens.push({ kind: 'id', text: match[2] });
    else tokens.push({ kind: 'op', text: match[3] });
    index = pattern.lastIndex;
  }
  return tokens;
}

export function parseFormula(source: string): Node {
  if (typeof source !== 'string' || !source.trim())
    throw new PayrollFormulaError('FORMULA_SYNTAX', 'Formula is empty.');
  if (source.length > MAX_FORMULA_LENGTH)
    throw new PayrollFormulaError('FORMULA_TOO_COMPLEX', 'Formula too long.');
  const tokens = tokenize(source);
  let position = 0;
  const peek = () => tokens[position];
  const expectOp = (text: string) => {
    const token = tokens[position];
    if (!token || token.kind !== 'op' || token.text !== text)
      throw new PayrollFormulaError('FORMULA_SYNTAX', `Expected '${text}'.`);
    position += 1;
  };

  function expression(depth: number): Node {
    if (depth > MAX_DEPTH)
      throw new PayrollFormulaError('FORMULA_TOO_COMPLEX', 'Too deep.');
    let node = term(depth);
    for (;;) {
      const token = peek();
      if (token?.kind === 'op' && (token.text === '+' || token.text === '-')) {
        position += 1;
        node = {
          type: 'bin',
          op: token.text,
          left: node,
          right: term(depth),
        };
      } else return node;
    }
  }

  function term(depth: number): Node {
    let node = unary(depth);
    for (;;) {
      const token = peek();
      if (token?.kind === 'op' && (token.text === '*' || token.text === '/')) {
        position += 1;
        node = {
          type: 'bin',
          op: token.text,
          left: node,
          right: unary(depth),
        };
      } else return node;
    }
  }

  function unary(depth: number): Node {
    const token = peek();
    if (token?.kind === 'op' && token.text === '-') {
      position += 1;
      return { type: 'neg', arg: unary(depth + 1) };
    }
    return primary(depth);
  }

  function primary(depth: number): Node {
    const token = peek();
    if (!token)
      throw new PayrollFormulaError('FORMULA_SYNTAX', 'Unexpected end.');
    position += 1;
    if (token.kind === 'num')
      return { type: 'num', value: parseDecimal(token.text) };
    if (token.kind === 'op' && token.text === '(') {
      const inner = expression(depth + 1);
      expectOp(')');
      return inner;
    }
    if (token.kind === 'id') {
      const next = peek();
      if (next?.kind === 'op' && next.text === '(') {
        if (!['min', 'max', 'round'].includes(token.text))
          throw new PayrollFormulaError(
            'UNKNOWN_IDENTIFIER',
            `Unknown function ${token.text}.`,
          );
        position += 1;
        const args: Node[] = [expression(depth + 1)];
        while (peek()?.kind === 'op' && peek().text === ',') {
          position += 1;
          args.push(expression(depth + 1));
        }
        expectOp(')');
        const fn = token.text as 'min' | 'max' | 'round';
        if (fn === 'round') {
          const digits = args[1];
          if (
            args.length !== 2 ||
            digits.type !== 'num' ||
            digits.value % SCALE !== 0n ||
            digits.value < 0n ||
            digits.value > 4n * SCALE
          )
            throw new PayrollFormulaError(
              'FORMULA_SYNTAX',
              'round(x, digits) needs digits 0-4.',
            );
        } else if (args.length < 2) {
          throw new PayrollFormulaError(
            'FORMULA_SYNTAX',
            `${fn} needs at least two arguments.`,
          );
        }
        return { type: 'call', fn, args };
      }
      if (['min', 'max', 'round'].includes(token.text))
        throw new PayrollFormulaError('FORMULA_SYNTAX', 'Function needs ().');
      return { type: 'var', name: token.text };
    }
    throw new PayrollFormulaError(
      'FORMULA_SYNTAX',
      `Unexpected '${token.text}'.`,
    );
  }

  const node = expression(0);
  if (position !== tokens.length)
    throw new PayrollFormulaError(
      'FORMULA_SYNTAX',
      'Unexpected trailing input.',
    );
  return node;
}

export function identifiers(node: Node, into = new Set<string>()): Set<string> {
  if (node.type === 'var') into.add(node.name);
  else if (node.type === 'neg') identifiers(node.arg, into);
  else if (node.type === 'bin') {
    identifiers(node.left, into);
    identifiers(node.right, into);
  } else if (node.type === 'call')
    node.args.forEach((a) => identifiers(a, into));
  return into;
}

export function evaluate(
  node: Node,
  vars: ReadonlyMap<string, bigint>,
): bigint {
  switch (node.type) {
    case 'num':
      return node.value;
    case 'var': {
      const value = vars.get(node.name);
      if (value === undefined)
        throw new PayrollFormulaError(
          'MISSING_INPUT',
          `Missing input ${node.name}.`,
        );
      return value;
    }
    case 'neg':
      return -evaluate(node.arg, vars);
    case 'bin': {
      const left = evaluate(node.left, vars);
      const right = evaluate(node.right, vars);
      if (node.op === '+') return checked(left + right);
      if (node.op === '-') return checked(left - right);
      if (node.op === '*') return checked(divRound(left * right, SCALE));
      return checked(divRound(left * SCALE, right));
    }
    case 'call': {
      if (node.fn === 'round') {
        const digits = Number(
          (node.args[1] as { value: bigint }).value / SCALE,
        );
        return roundTo(evaluate(node.args[0], vars), digits);
      }
      const values = node.args.map((arg) => evaluate(arg, vars));
      return values.reduce((a, b) =>
        node.fn === 'min' ? (b < a ? b : a) : b > a ? b : a,
      );
    }
  }
}

// ---------- rule sets ----------

export type ComponentKind = 'earning' | 'deduction' | 'info';

export interface PayrollComponent {
  readonly code: string;
  readonly name: string;
  readonly kind: ComponentKind;
  readonly formula: string;
  /** Decimal places kept after rounding, 0-4 (0 for VND). */
  readonly rounding: number;
}

export interface PayrollRuleDefinition {
  readonly inputs: readonly string[];
  readonly components: readonly PayrollComponent[];
}

const RESERVED = new Set(['min', 'max', 'round', 'gross', 'deductions', 'net']);

/**
 * Validates a whole rule set: identifiers, uniqueness, and that every formula
 * only references declared inputs or components defined before it.
 */
export function validateRuleDefinition(
  definition: PayrollRuleDefinition,
): void {
  const known = new Set<string>();
  for (const input of definition.inputs) {
    if (!IDENTIFIER.test(input) || RESERVED.has(input) || known.has(input))
      throw new PayrollFormulaError(
        'UNKNOWN_IDENTIFIER',
        `Invalid input name ${input}.`,
      );
    known.add(input);
  }
  for (const component of definition.components) {
    if (
      !IDENTIFIER.test(component.code) ||
      RESERVED.has(component.code) ||
      known.has(component.code)
    )
      throw new PayrollFormulaError(
        'UNKNOWN_IDENTIFIER',
        `Invalid component code ${component.code}.`,
      );
    for (const name of identifiers(parseFormula(component.formula))) {
      if (!known.has(name))
        throw new PayrollFormulaError(
          'UNKNOWN_IDENTIFIER',
          `${component.code} uses unknown ${name}.`,
        );
    }
    known.add(component.code);
  }
}

export interface ComputedLine {
  readonly status: 'ok' | 'blocked';
  readonly errorCode: string | null;
  readonly components: readonly {
    code: string;
    name: string;
    kind: ComponentKind;
    amount: string;
  }[];
  /** null when blocked: a missing source is never reported as 0. */
  readonly gross: string | null;
  readonly deductions: string | null;
  readonly net: string | null;
}

/** Same definition + same input → same output, byte for byte. */
export function computeLine(
  definition: PayrollRuleDefinition,
  values: Readonly<Record<string, string>>,
): ComputedLine {
  const vars = new Map<string, bigint>();
  try {
    for (const input of definition.inputs) {
      const raw = values[input];
      if (raw === undefined || raw === null)
        throw new PayrollFormulaError('MISSING_INPUT', `Missing ${input}.`);
      vars.set(input, parseDecimal(raw));
    }
    let gross = 0n;
    let deductions = 0n;
    const components = definition.components.map((component) => {
      const amount = roundTo(
        evaluate(parseFormula(component.formula), vars),
        component.rounding,
      );
      vars.set(component.code, amount);
      if (component.kind === 'earning') gross += amount;
      if (component.kind === 'deduction') deductions += amount;
      return {
        code: component.code,
        name: component.name,
        kind: component.kind,
        amount: formatDecimal(amount, component.rounding),
      };
    });
    return {
      status: 'ok',
      errorCode: null,
      components,
      gross: formatDecimal(gross, 4),
      deductions: formatDecimal(deductions, 4),
      net: formatDecimal(checked(gross - deductions), 4),
    };
  } catch (error) {
    if (!(error instanceof PayrollFormulaError)) throw error;
    return {
      status: 'blocked',
      errorCode: error.code,
      components: [],
      gross: null,
      deductions: null,
      net: null,
    };
  }
}
