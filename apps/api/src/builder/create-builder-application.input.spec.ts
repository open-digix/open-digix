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
import { parseCreateBuilderApplicationBody } from './create-builder-application.input';

describe('parseCreateBuilderApplicationBody', () => {
  it('normalizes a valid request body', () => {
    expect(
      parseCreateBuilderApplicationBody({
        appKey: 'purchase_request',
        name: '  Purchase request  ',
        goal: '  Control purchase approvals  ',
        departmentRefs: [' finance ', 'operations'],
        templateKey: 'purchase_v1',
      }),
    ).toEqual({
      appKey: 'purchase_request',
      name: 'Purchase request',
      goal: 'Control purchase approvals',
      departmentRefs: ['finance', 'operations'],
      templateKey: 'purchase_v1',
    });
  });

  it('defaults omitted department references to an empty list', () => {
    expect(
      parseCreateBuilderApplicationBody({
        appKey: 'blank_request',
        name: 'Blank request',
        goal: 'Build manually',
      }),
    ).toMatchObject({ departmentRefs: [] });
  });

  it.each([null, [], 'invalid'])('rejects a non-object body', (body) => {
    expectInvalid(body, '/');
  });

  it('rejects unknown properties including client-selected tenant context', () => {
    expectInvalid(
      {
        appKey: 'blank_request',
        name: 'Blank request',
        goal: 'Build manually',
        tenantId: 'client-controlled',
      },
      '/tenantId',
    );
  });

  it('rejects missing or malformed required strings', () => {
    expectInvalid(
      { appKey: 'Invalid Key', name: ' ', goal: 123 },
      '/appKey',
      '/name',
      '/goal',
    );
  });

  it('rejects invalid or duplicate department references', () => {
    expectInvalid(
      {
        appKey: 'blank_request',
        name: 'Blank request',
        goal: 'Build manually',
        departmentRefs: ['finance', ' finance ', 123],
      },
      '/departmentRefs/1',
      '/departmentRefs/2',
    );
  });

  it('rejects a malformed template key', () => {
    expectInvalid(
      {
        appKey: 'blank_request',
        name: 'Blank request',
        goal: 'Build manually',
        templateKey: 'Purchase Template',
      },
      '/templateKey',
    );
  });

  it('accepts the v2.5 creation contract without a goal', () => {
    expect(
      parseCreateBuilderApplicationBody({
        schemaVersion: '2.5',
        appKey: 'crm_app',
        name: 'CRM app',
        startingPoint: 'crm',
        presetVersion: 1,
      }),
    ).toEqual({
      schemaVersion: '2.5',
      appKey: 'crm_app',
      name: 'CRM app',
      departmentRefs: [],
      startingPoint: 'crm',
      presetVersion: 1,
    });
  });

  it('accepts the HR starter for schema v2.5', () => {
    expect(
      parseCreateBuilderApplicationBody({
        schemaVersion: '2.5',
        appKey: 'hr_app',
        name: 'HR app',
        startingPoint: 'hr',
        presetVersion: 1,
      }),
    ).toMatchObject({ startingPoint: 'hr', schemaVersion: '2.5' });
  });

  it('rejects v2.5 template keys and invalid preset metadata', () => {
    expectInvalid(
      {
        schemaVersion: '2.5',
        appKey: 'crm_app',
        name: 'CRM app',
        templateKey: 'legacy_template',
        startingPoint: 'finance',
        presetVersion: 0,
      },
      '/templateKey',
      '/startingPoint',
      '/presetVersion',
    );
  });
});

function expectInvalid(body: unknown, ...paths: string[]): void {
  try {
    parseCreateBuilderApplicationBody(body);
    throw new Error('Expected parser to reject the request body');
  } catch (error) {
    expect(error).toBeInstanceOf(BadRequestException);
    const response = (error as BadRequestException).getResponse() as {
      error: { code: string; issues: Array<{ path: string }> };
    };
    expect(response.error.code).toBe('INVALID_APP_INPUT');
    expect(response.error.issues.map(({ path }) => path)).toEqual(
      expect.arrayContaining(paths),
    );
  }
}
