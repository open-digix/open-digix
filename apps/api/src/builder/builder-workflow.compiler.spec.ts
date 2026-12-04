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
  BuilderWorkflowCompiler,
  UnsupportedBuilderWorkflowError,
} from './builder-workflow.compiler';
import type { AppV2Definition } from '../validator/app-v2.validator';

const baseDefinition: AppV2Definition = {
  tenantId: 'tenant-alpha',
  appId: 'purchase-app',
  version: 1,
  features: [],
  roles: [],
  pages: [],
  workflows: [
    {
      id: 'purchase_approval',
      featureId: 'erp.purchase_requests',
      trigger: 'submit',
    },
  ],
};

describe('BuilderWorkflowCompiler', () => {
  const compiler = new BuilderWorkflowCompiler();

  it('compiles the supported purchase approval workflow', () => {
    const result = compiler.compile(
      baseDefinition,
      'tenant-alpha',
      'purchase-app',
      1,
    );

    expect(result).toMatchObject({
      workflowId: 'purchase_approval',
      processKey: 'p_tenant-alpha_purchase-app_v1_purchase_approval',
      resourceName: 'purchase_approval.bpmn20.xml',
    });
    expect(result?.processKey).toMatch(/^p_[A-Za-z0-9._-]+$/);
    expect(result?.processKey).not.toContain(':');
    expect(result?.bpmnXml).toContain('flowable:candidateGroups="approver"');
    expect(result?.bpmnXml).toContain('id="approval"');
  });

  it('returns no deployment when the draft has no workflow', () => {
    expect(
      compiler.compile(
        { ...baseDefinition, workflows: [] },
        'tenant',
        'app',
        1,
      ),
    ).toBeNull();
  });

  it('fails closed for an unsupported workflow', () => {
    expect(() =>
      compiler.compile(
        {
          ...baseDefinition,
          workflows: [
            {
              id: 'unknown',
              featureId: 'crm.customers',
              trigger: 'create',
            },
          ],
        },
        'tenant-alpha',
        'app',
        1,
      ),
    ).toThrow(UnsupportedBuilderWorkflowError);
  });

  it('rejects multiple workflows while the application version stores one definition id', () => {
    expect(() =>
      compiler.compile(
        {
          ...baseDefinition,
          workflows: [
            ...baseDefinition.workflows!,
            {
              id: 'second',
              featureId: 'erp.purchase_requests',
              trigger: 'submit',
            },
          ],
        },
        'tenant-alpha',
        'app',
        1,
      ),
    ).toThrow(UnsupportedBuilderWorkflowError);
  });
});
