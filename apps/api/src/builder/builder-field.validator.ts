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
  BuilderFieldDefinition,
  BuilderValidationIssue,
} from './builder.types';

export function validateBuilderFields(
  fields: readonly BuilderFieldDefinition[],
): BuilderValidationIssue[] {
  const issues: BuilderValidationIssue[] = [];
  const seenIds = new Set<string>();

  fields.forEach((field, index) => {
    const path = `/fields/${index}`;

    if (seenIds.has(field.id)) {
      issues.push(
        issue(
          'DUPLICATE_FIELD',
          `${path}/id`,
          `Field identifier '${field.id}' is duplicated.`,
        ),
      );
    }
    seenIds.add(field.id);

    validateBounds(field, path, issues);
    validateOptions(field, path, issues);
  });

  return issues;
}

function validateBounds(
  field: BuilderFieldDefinition,
  path: string,
  issues: BuilderValidationIssue[],
): void {
  const acceptsBounds = field.type === 'integer' || field.type === 'string';

  if (!acceptsBounds && (field.min !== undefined || field.max !== undefined)) {
    issues.push(
      issue(
        'FIELD_BOUNDS_NOT_SUPPORTED',
        path,
        `Field '${field.id}' of type '${field.type}' cannot define min or max.`,
      ),
    );
  }

  if (
    field.min !== undefined &&
    field.max !== undefined &&
    field.min > field.max
  ) {
    issues.push(
      issue(
        'INVALID_FIELD_BOUNDS',
        path,
        `Field '${field.id}' must have min less than or equal to max.`,
      ),
    );
  }
}

function validateOptions(
  field: BuilderFieldDefinition,
  path: string,
  issues: BuilderValidationIssue[],
): void {
  if (field.type === 'enum' && !field.options) {
    issues.push(
      issue(
        'ENUM_OPTIONS_REQUIRED',
        `${path}/options`,
        `Enum field '${field.id}' must define options.`,
      ),
    );
  }

  if (field.type !== 'enum' && field.options) {
    issues.push(
      issue(
        'FIELD_OPTIONS_NOT_SUPPORTED',
        `${path}/options`,
        'Only enum fields may define options.',
      ),
    );
  }
}

function issue(
  code: string,
  path: string,
  message: string,
): BuilderValidationIssue {
  return { severity: 'error', code, path, message };
}
