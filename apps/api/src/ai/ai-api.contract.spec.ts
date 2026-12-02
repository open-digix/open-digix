import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import type { AskAiResponse, SuggestWorkflowResponse } from './ai-api.contract';

interface Operation {
  security: readonly { bearerAuth: readonly [] }[];
  parameters: readonly { name: string }[];
  requestBody?: {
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
    expect(suggest.requestBody).toBeUndefined();
    expect(suggest.parameters[1].name).toBe('version');
  });

  it('validates the three answer examples against the public schemas', () => {
    const examples = ask.responses['200'].content['application/json'].examples;
    expect(
      validateExample(
        'Answered',
        examples.answered.value as unknown as AskAiResponse,
      ),
    ).toBe(true);
    expect(validateExample('NoEvidence', examples.no_evidence.value)).toBe(
      true,
    );
    expect(validateExample('Unavailable', examples.unavailable.value)).toBe(
      true,
    );
    expect(examples.no_evidence.value).toEqual({
      status: 'no_evidence',
      citations: [],
    });
    expect(examples.no_evidence.value.answer).toBeUndefined();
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
