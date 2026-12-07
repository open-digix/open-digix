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

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import type { AskAiResponse, SuggestWorkflowResponse } from './ai-api.contract';

interface Operation {
  security: readonly { bearerAuth: readonly [] }[];
  parameters: readonly { name: string }[];
  requestBody?: {
    required?: boolean;
    content: {
      'application/json': { schema: { properties: Record<string, unknown> } };
    };
  };
  responses: Record<
    string,
    {
      content: {
        'application/json': {
          examples: Record<string, { value: Record<string, unknown> }>;
        };
      };
    }
  >;
}

interface ContractSpec {
  paths: Record<string, { post: Operation }>;
  components: {
    schemas: {
      Suggested: { properties: { suggestion: { $ref: string } } };
    };
    responses: Record<
      string,
      {
        content: {
          'application/json': {
            example?: { error: { code: string } };
            examples?: Record<string, { value: { error: { code: string } } }>;
          };
        };
      }
    >;
  };
}

const repoRoot = resolve(__dirname, '../../../..');
const specPath = resolve(repoRoot, 'docs/reference/api/ai-v1.openapi.json');
const draftPath = resolve(
  repoRoot,
  'docs/reference/schema/digix-app-draft-v2.5.schema.json',
);
const spec = JSON.parse(readFileSync(specPath, 'utf8')) as ContractSpec;
const draft = JSON.parse(readFileSync(draftPath, 'utf8')) as Record<
  string,
  unknown
>;

function validateExample(schemaName: string, value: unknown): boolean {
  const ajv = new Ajv2020({ strict: false, validateFormats: false });
  ajv.addSchema(draft, pathToFileURL(draftPath).href);
  const schema = {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $id: pathToFileURL(specPath).href,
    ...spec,
    $ref: `#/components/schemas/${schemaName}`,
  };
  const validate = ajv.compile(schema);
  const valid = validate(value);
  if (!valid) throw new Error(JSON.stringify(validate.errors));
  return valid;
}

describe('B13b public API contract (no HTTP controller)', () => {
  const ask = spec.paths['/v1/apps/{appId}/ai/ask'].post;
  const suggest =
    spec.paths['/v1/apps/{appId}/drafts/{version}/ai-suggestions'].post;

  it('publishes two scoped POST operations and all planned HTTP outcomes', () => {
    for (const operation of [ask, suggest]) {
      expect(operation.security).toEqual([{ bearerAuth: [] }]);
      expect(Object.keys(operation.responses).sort()).toEqual([
        '200',
        '401',
        '403',
        '404',
        '409',
        '422',
      ]);
    }
    expect(
      Object.keys(
        ask.requestBody!.content['application/json'].schema.properties,
      ),
    ).toEqual(['question']);
    expect(suggest.requestBody!.required).toBe(false);
    expect(
      Object.keys(
        suggest.requestBody!.content['application/json'].schema.properties,
      ),
    ).toEqual(['definition', 'baseLockVersion', 'baseSnapshotChecksum']);
    expect(suggest.parameters[1].name).toBe('version');
  });

  it('validates the three answer examples against the public schemas', () => {
    const examples = ask.responses['200'].content['application/json'].examples;
    const answered = examples.answered.value as unknown as Extract<
      AskAiResponse,
      { status: 'answered' }
    >;
    expect(validateExample('Answered', answered)).toBe(true);
    expect(answered.segments.map((segment) => segment.text).join('')).toBe(
      answered.answer,
    );
    expect(
      answered.segments.every((segment) =>
        segment.citationIndexes.every(
          (index) => index >= 1 && index <= answered.citations.length,
        ),
      ),
    ).toBe(true);
    expect(validateExample('NoEvidence', examples.no_evidence.value)).toBe(
      true,
    );
    expect(validateExample('Unavailable', examples.unavailable.value)).toBe(
      true,
    );
    expect(
      validateExample('Unavailable', examples.temporarily_unavailable.value),
    ).toBe(true);
    expect(() =>
      validateExample('Unavailable', {
        status: 'unavailable',
        citations: [],
      }),
    ).toThrow();
    expect(examples.no_evidence.value).toEqual({
      status: 'no_evidence',
      citations: [],
    });
    expect(examples.no_evidence.value.answer).toBeUndefined();
    expect(examples.no_evidence.value.segments).toBeUndefined();
  });

  it('references the draft v2.5 schema and validates the suggestion example', () => {
    expect(spec.components.schemas.Suggested.properties.suggestion.$ref).toBe(
      '../schema/digix-app-draft-v2.5.schema.json',
    );
    const example = suggest.responses['200'].content['application/json']
      .examples.suggested.value as unknown as Extract<
      SuggestWorkflowResponse,
      { status: 'suggested' }
    >;
    expect(validateExample('Suggested', example)).toBe(true);
    expect(example.suggestion.appId).toBe(
      '22222222-2222-4222-8222-222222222222',
    );
    for (const snapshotChecksum of ['short', 'A'.repeat(64), 'g'.repeat(64)]) {
      expect(() =>
        validateExample('Suggested', { ...example, snapshotChecksum }),
      ).toThrow();
    }
    expect(() =>
      validateExample('Suggested', { ...example, citations: [] }),
    ).toThrow();
    const examples =
      suggest.responses['200'].content['application/json'].examples;
    expect(validateExample('Unavailable', examples.unavailable.value)).toBe(
      true,
    );
    expect(
      validateExample('Unavailable', examples.temporarily_unavailable.value),
    ).toBe(true);
  });

  it('rejects whitespace-only questions and publishes stable error examples', () => {
    const ajv = new Ajv2020({ strict: false });
    const validate = ajv.compile(
      ask.requestBody!.content['application/json'].schema,
    );
    expect(validate({ question: '   \n\t' })).toBe(false);
    expect(validate({ question: '  Ý kiến?  ' })).toBe(true);
    expect(validate({ question: 'x'.repeat(4001) })).toBe(false);

    const errorCodes = [
      ['404', 'APP_NOT_FOUND'],
      ['422', 'INVALID_INPUT'],
    ] as const;
    for (const operation of [ask, suggest]) {
      for (const [status, code] of errorCodes) {
        const ref = operation.responses[status] as unknown as {
          $ref: string;
        };
        const responseName = ref.$ref.split('/').at(-1)!;
        expect(
          spec.components.responses[responseName].content['application/json']
            .example?.error.code,
        ).toBe(code);
      }
    }
    const unauthorized =
      spec.components.responses.Unauthorized.content['application/json']
        .examples!;
    for (const response of Object.values(spec.components.responses)) {
      const content = response.content['application/json'];
      if (content.example) {
        expect(validateExample('ApiError', content.example)).toBe(true);
      }
      for (const example of Object.values(content.examples ?? {})) {
        expect(validateExample('ApiError', example.value)).toBe(true);
      }
    }
    expect(unauthorized.missingToken.value.error.code).toBe(
      'AUTHENTICATION_REQUIRED',
    );
    expect(unauthorized.invalidToken.value.error.code).toBe(
      'INVALID_ACCESS_TOKEN',
    );
    const forbidden =
      spec.components.responses.Forbidden.content['application/json'].examples!;
    expect(forbidden.missingPermission.value.error.code).toBe(
      'APP_PERMISSION_REQUIRED',
    );
    expect(forbidden.missingAppRole.value.error.code).toBe('APP_ROLE_REQUIRED');
    for (const [operation, code] of [
      [ask, 'VERSION_UNAVAILABLE'],
      [suggest, 'VERSION_CONFLICT'],
    ] as const) {
      const ref = operation.responses['409'] as unknown as { $ref: string };
      const responseName = ref.$ref.split('/').at(-1)!;
      expect(
        spec.components.responses[responseName].content['application/json']
          .example?.error.code,
      ).toBe(code);
    }
  });

  it('rejects leaks and answered responses without authorized citations', () => {
    const examples = ask.responses['200'].content['application/json'].examples;
    const answered = examples.answered.value as unknown as Extract<
      AskAiResponse,
      { status: 'answered' }
    >;
    expect(() =>
      validateExample('Answered', {
        ...answered,
        citations: [],
      }),
    ).toThrow();
    expect(() =>
      validateExample('Answered', {
        ...answered,
        segments: [{ text: answered.answer, citationIndexes: [0] }],
      }),
    ).toThrow();
    expect(() =>
      validateExample('Answered', { ...answered, segments: [] }),
    ).toThrow();
    for (const reason of ['disabled', 'temporarily_unavailable']) {
      expect(() =>
        validateExample('Unavailable', {
          status: 'unavailable',
          reason,
          retryable: reason === 'disabled',
          citations: [],
        }),
      ).toThrow();
    }
    expect(() =>
      validateExample('NoEvidence', {
        status: 'no_evidence',
        citations: [],
        title: 'private document',
      }),
    ).toThrow();
    expect(() =>
      validateExample('Answered', {
        ...answered,
        citations: [{ ...answered.citations[0], policyStamp: 'secret' }],
      }),
    ).toThrow();
  });
});
