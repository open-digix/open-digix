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

import type { AppV2Definition } from '../validator/app-v2.validator';

export class UnsupportedBuilderWorkflowError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnsupportedBuilderWorkflowError';
  }
}

export interface CompiledBuilderWorkflow {
  readonly workflowId: string;
  readonly processKey: string;
  readonly deploymentName: string;
  readonly resourceName: string;
  readonly bpmnXml: string;
}

const SUPPORTED_WORKFLOWS = new Map([
  [
    'erp.purchase_requests:submit',
    {
      taskName: 'Purchase request approval',
      candidateGroup: 'approver',
    },
  ],
]);

function safeIdentifier(value: string): string {
  return value.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
}

function xmlEscape(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export class BuilderWorkflowCompiler {
  compile(
    definition: AppV2Definition,
    tenantId: string,
    applicationId: string,
    version: number,
  ): CompiledBuilderWorkflow | null {
    const workflows = definition.workflows ?? [];
    if (workflows.length === 0) return null;
    if (workflows.length !== 1) {
      throw new UnsupportedBuilderWorkflowError(
        'Publishing more than one workflow is not supported yet.',
      );
    }

    const workflow = workflows[0];
    const support = SUPPORTED_WORKFLOWS.get(
      `${workflow.featureId}:${workflow.trigger}`,
    );
    if (!support) {
      throw new UnsupportedBuilderWorkflowError(
        `Workflow ${workflow.featureId}:${workflow.trigger} is not supported for publish.`,
      );
    }

    const processKey = safeIdentifier(
      `p_${tenantId}_${applicationId}_v${version}_${workflow.id}`,
    );
    const resourceName = `${safeIdentifier(workflow.id)}.bpmn20.xml`;
    const escapedProcessKey = xmlEscape(processKey);
    const escapedTaskName = xmlEscape(support.taskName);
    const escapedCandidateGroup = xmlEscape(support.candidateGroup);

    return {
      workflowId: workflow.id,
      processKey,
      deploymentName: `DigiX ${workflow.id} v${version}`,
      resourceName,
      bpmnXml: `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn" targetNamespace="https://digix.test/workflow">
  <process id="${escapedProcessKey}" name="${escapedTaskName}" isExecutable="true">
    <startEvent id="start" />
    <userTask id="approval" name="${escapedTaskName}" flowable:candidateGroups="${escapedCandidateGroup}" />
    <endEvent id="end" />
    <sequenceFlow id="start_to_approval" sourceRef="start" targetRef="approval" />
    <sequenceFlow id="approval_to_end" sourceRef="approval" targetRef="end" />
  </process>
</definitions>`,
    };
  }
}
