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

import { Injectable } from '@nestjs/common';
import { WorkflowClient, WorkflowRequestError } from './workflow.client';

const IDENTIFIER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,254}$/;
const RESOURCE_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,230}\.bpmn20\.xml$/;

export interface DeployWorkflowDefinitionInput {
  tenantId: string;
  deploymentKey: string;
  deploymentName: string;
  resourceName: string;
  bpmnXml: string;
}

export interface WorkflowDeployment {
  id: string;
  name: string;
  tenantId: string;
  deploymentTime: string;
}

export interface FindWorkflowDefinitionInput {
  tenantId: string;
  deploymentId: string;
  processKey?: string;
}

export interface VerifyWorkflowDefinitionInput {
  tenantId: string;
  deploymentId: string;
  definitionId: string;
}

interface FlowableDeploymentResponse {
  id?: unknown;
  name?: unknown;
  tenantId?: unknown;
  deploymentTime?: unknown;
}

interface FlowableProcessDefinitionListResponse {
  data?: unknown;
}

interface FlowableProcessDefinitionResponse {
  id?: unknown;
  deploymentId?: unknown;
  tenantId?: unknown;
}

function validateIdentifier(value: string, field: string): void {
  if (!IDENTIFIER_PATTERN.test(value)) {
    throw new Error(
      `${field} must start with an alphanumeric character and contain only letters, numbers, dot, underscore, colon, or hyphen`,
    );
  }
}

function validateInput(input: DeployWorkflowDefinitionInput): void {
  validateIdentifier(input.tenantId, 'tenantId');
  validateIdentifier(input.deploymentKey, 'deploymentKey');

  if (
    input.deploymentName.length === 0 ||
    input.deploymentName.length > 255 ||
    input.deploymentName.trim() !== input.deploymentName ||
    /[\r\n]/.test(input.deploymentName)
  ) {
    throw new Error(
      'deploymentName must be 1-255 characters without surrounding whitespace or line breaks',
    );
  }

  if (!RESOURCE_NAME_PATTERN.test(input.resourceName)) {
    throw new Error(
      'resourceName must be a safe filename ending in .bpmn20.xml',
    );
  }

  if (input.bpmnXml.trim().length === 0) {
    throw new Error('bpmnXml must not be empty');
  }
}

function responseString(
  response: FlowableDeploymentResponse,
  field: keyof FlowableDeploymentResponse,
): string {
  const value = response[field];
  if (typeof value !== 'string' || value.length === 0) {
    throw new WorkflowRequestError(
      `Workflow deployment response is missing ${field}`,
      'invalid_response',
      201,
      false,
    );
  }
  return value;
}

@Injectable()
export class WorkflowDeploymentService {
  constructor(private readonly client: WorkflowClient) {}

  async deployGeneratedDefinition(
    input: DeployWorkflowDefinitionInput,
  ): Promise<WorkflowDeployment> {
    validateInput(input);

    const form = new FormData();
    form.append(
      'file',
      new Blob([input.bpmnXml], { type: 'application/xml' }),
      input.resourceName,
    );

    const response = await this.client.request<FlowableDeploymentResponse>(
      '/service/repository/deployments',
      {
        method: 'POST',
        query: new URLSearchParams({
          tenantId: input.tenantId,
          deploymentKey: input.deploymentKey,
          deploymentName: input.deploymentName,
        }),
        form,
      },
    );

    const deployment: WorkflowDeployment = {
      id: responseString(response, 'id'),
      name: responseString(response, 'name'),
      tenantId: responseString(response, 'tenantId'),
      deploymentTime: responseString(response, 'deploymentTime'),
    };

    if (deployment.tenantId !== input.tenantId) {
      throw new WorkflowRequestError(
        'Workflow deployment response belongs to a different tenant',
        'invalid_response',
        201,
        false,
      );
    }

    return deployment;
  }

  async findProcessDefinitionId(
    input: FindWorkflowDefinitionInput,
  ): Promise<string> {
    validateIdentifier(input.tenantId, 'tenantId');
    validateIdentifier(input.deploymentId, 'deploymentId');
    if (input.processKey !== undefined) {
      validateIdentifier(input.processKey, 'processKey');
    }

    const response =
      await this.client.request<FlowableProcessDefinitionListResponse>(
        '/service/repository/process-definitions',
        {
          query: new URLSearchParams({
            deploymentId: input.deploymentId,
            tenantId: input.tenantId,
          }),
        },
      );

    if (!Array.isArray(response.data)) {
      throw new WorkflowRequestError(
        'Workflow process definition response is missing data',
        'invalid_response',
        200,
        false,
      );
    }

    const definitions = response.data.filter(
      (candidate): candidate is Record<string, unknown> =>
        typeof candidate === 'object' && candidate !== null,
    );
    const matches = definitions.filter((record) => {
      return (
        record.deploymentId === input.deploymentId &&
        record.tenantId === input.tenantId &&
        (input.processKey === undefined || record.key === input.processKey)
      );
    });
    const definition = matches.length === 1 ? matches[0] : undefined;

    if (typeof definition !== 'object' || definition === null) {
      throw new WorkflowRequestError(
        matches.length > 1
          ? 'Workflow deployment contains multiple matching process definitions'
          : 'Workflow process definition was not found for the deployment',
        'invalid_response',
        200,
        false,
      );
    }

    const id = definition.id;
    if (typeof id !== 'string' || id.length === 0) {
      throw new WorkflowRequestError(
        'Workflow process definition response is missing id',
        'invalid_response',
        200,
        false,
      );
    }

    return id;
  }

  async verifyProcessDefinition(
    input: VerifyWorkflowDefinitionInput,
  ): Promise<void> {
    validateIdentifier(input.tenantId, 'tenantId');
    validateIdentifier(input.deploymentId, 'deploymentId');
    validateIdentifier(input.definitionId, 'definitionId');

    const response =
      await this.client.request<FlowableProcessDefinitionResponse>(
        `/service/repository/process-definitions/${encodeURIComponent(input.definitionId)}`,
        {
          query: new URLSearchParams({ tenantId: input.tenantId }),
        },
      );

    if (
      response.id !== input.definitionId ||
      response.deploymentId !== input.deploymentId ||
      response.tenantId !== input.tenantId
    ) {
      throw new WorkflowRequestError(
        'Workflow process definition does not match the published tenant scope',
        'invalid_response',
        200,
        false,
      );
    }
  }
}
