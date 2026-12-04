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

import type {
  BuilderComparison,
  BuilderComparisonValue,
  BuilderCondition,
} from './builder.types';

export type BuilderConditionValues = Readonly<
  Record<string, BuilderComparisonValue | undefined>
>;

export function evaluateBuilderCondition(
  condition: BuilderCondition,
  values: BuilderConditionValues,
): boolean {
  return condition.all.every((comparison) =>
    evaluateComparison(comparison, values[comparison.field]),
  );
}

function evaluateComparison(
  comparison: BuilderComparison,
  actualValue: BuilderComparisonValue | undefined,
): boolean {
  if (actualValue === undefined) return false;

  switch (comparison.op) {
    case 'eq':
      return actualValue === comparison.value;
    case 'lt':
      return (
        typeof actualValue === 'number' &&
        typeof comparison.value === 'number' &&
        actualValue < comparison.value
      );
    case 'gte':
      return (
        typeof actualValue === 'number' &&
        typeof comparison.value === 'number' &&
        actualValue >= comparison.value
      );
  }
}
