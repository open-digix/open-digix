/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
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
