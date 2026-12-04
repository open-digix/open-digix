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

import type { WorkflowRequestOptions, WorkflowClient } from './workflow.client';
import {
  WorkflowDeploymentService,
  type DeployWorkflowDefinitionInput,
} from './workflow-deployment.service';

describe('WorkflowDeploymentService', () => {
  type Request = (
    path: string,
    options?: WorkflowRequestOptions,
  ) => Promise<unknown>;

  const input: DeployWorkflowDefinitionInput = {
    tenantId: 'tenant-beta',
    deploymentKey: 'tenant-beta:leave-request:v1',
    deploymentName: 'Leave request v1',
    resourceName: 'tenant-beta_leave-request_v1.bpmn20.xml',
    bpmnXml: '<?xml version="1.0"?><definitions />',
  };
  const flowableResponse = {
    id: 'deployment-1',
    name: 'Leave request v1',
    tenantId: 'tenant-beta',
    deploymentTime: '2026-11-14T01:00:00.000+0000',
    url: 'http://workflow-engine/internal-url',
  };
  let request: jest.MockedFunction<Request>;
  let service: WorkflowDeploymentService;

  beforeEach(() => {
    request = jest.fn<
      Promise<unknown>,
      [path: string, options?: WorkflowRequestOptions]
    >();
    service = new WorkflowDeploymentService({
      request,
    } as unknown as WorkflowClient);
  });

  it('deploys generated BPMN in the tenant namespace', async () => {
    request.mockResolvedValueOnce(flowableResponse);

    await expect(service.deployGeneratedDefinition(input)).resolves.toEqual({
      id: 'deployment-1',
      name: 'Leave request v1',
      tenantId: 'tenant-beta',
      deploymentTime: '2026-11-14T01:00:00.000+0000',
    });

    expect(request).toHaveBeenCalledTimes(1);
    const [path, options] = request.mock.calls[0];
    expect(path).toBe('/service/repository/deployments');
    expect(options?.method).toBe('POST');
    expect(options?.query?.toString()).toBe(
      'tenantId=tenant-beta&deploymentKey=tenant-beta%3Aleave-request%3Av1&deploymentName=Leave+request+v1',
    );

    const file = options?.form?.get('file');
    expect(file).toBeInstanceOf(File);
    if (!(file instanceof File)) {
      throw new Error('Expected the deployment form to contain a BPMN file');
    }
    expect(file.name).toBe('tenant-beta_leave-request_v1.bpmn20.xml');
    expect(file.type).toBe('application/xml');
    await expect(file.text()).resolves.toBe(input.bpmnXml);
  });

  it.each([
    ['tenantId', { tenantId: '../tenant-beta' }],
    ['deploymentKey', { deploymentKey: 'tenant beta/leave' }],
    ['deploymentName', { deploymentName: ' Leave request v1' }],
    ['resourceName', { resourceName: '../leave.bpmn20.xml' }],
    ['bpmnXml', { bpmnXml: '   ' }],
  ])('rejects an invalid %s before calling Flowable', async (_, change) => {
    await expect(
      service.deployGeneratedDefinition({ ...input, ...change }),
    ).rejects.toThrow();
    expect(request).not.toHaveBeenCalled();
  });

  it('rejects an incomplete Flowable response', async () => {
    request.mockResolvedValueOnce({ ...flowableResponse, id: undefined });

    await expect(
      service.deployGeneratedDefinition(input),
    ).rejects.toMatchObject({
      kind: 'invalid_response',
      status: 201,
      retryable: false,
    });
  });

  it('rejects a deployment response for another tenant', async () => {
    request.mockResolvedValueOnce({
      ...flowableResponse,
      tenantId: 'tenant-alpha',
    });

    await expect(
      service.deployGeneratedDefinition(input),
    ).rejects.toMatchObject({
      kind: 'invalid_response',
      status: 201,
      retryable: false,
    });
  });

  it('finds the process definition created by the deployment', async () => {
    request.mockResolvedValueOnce({
      data: [
        {
          id: 'other-definition',
          deploymentId: 'other-deployment',
          key: input.deploymentKey,
          tenantId: input.tenantId,
        },
        {
          id: 'definition-1',
          deploymentId: 'deployment-1',
          key: input.deploymentKey,
          tenantId: input.tenantId,
        },
      ],
      total: 2,
      start: 0,
      size: 10,
      order: 'asc',
      sort: 'id',
      totalPages: 1,
      startIndex: 0,
    });

    await expect(
      service.findProcessDefinitionId({
        tenantId: input.tenantId,
        deploymentId: 'deployment-1',
        processKey: input.deploymentKey,
      }),
    ).resolves.toBe('definition-1');

    const [path, options] = request.mock.calls[0];
    expect(path).toBe('/service/repository/process-definitions');
    expect(options?.query?.toString()).toBe(
      'deploymentId=deployment-1&tenantId=tenant-beta',
    );
  });

  it('fails closed when Flowable does not return a matching definition', async () => {
    request.mockResolvedValueOnce({ data: [] });

    await expect(
      service.findProcessDefinitionId({
        tenantId: input.tenantId,
        deploymentId: 'deployment-1',
        processKey: input.deploymentKey,
      }),
    ).rejects.toMatchObject({
      kind: 'invalid_response',
      status: 200,
      retryable: false,
    });
  });

  it('finds the only process definition by deployment when the stored id is missing', async () => {
    request.mockResolvedValueOnce({
      data: [
        {
          id: 'definition-1',
          deploymentId: 'deployment-1',
          tenantId: input.tenantId,
          key: input.deploymentKey,
        },
      ],
    });

    await expect(
      service.findProcessDefinitionId({
        tenantId: input.tenantId,
        deploymentId: 'deployment-1',
      }),
    ).resolves.toBe('definition-1');
  });

  it('verifies a stored process definition belongs to the deployment and tenant', async () => {
    request.mockResolvedValueOnce({
      id: 'definition-1',
      deploymentId: 'deployment-1',
      tenantId: input.tenantId,
    });

    await expect(
      service.verifyProcessDefinition({
        tenantId: input.tenantId,
        deploymentId: 'deployment-1',
        definitionId: 'definition-1',
      }),
    ).resolves.toBeUndefined();

    expect(request).toHaveBeenCalledWith(
      '/service/repository/process-definitions/definition-1',
      expect.objectContaining({
        query: new URLSearchParams({ tenantId: input.tenantId }),
      }),
    );
  });

  it('rejects a process definition from another deployment', async () => {
    request.mockResolvedValueOnce({
      id: 'definition-1',
      deploymentId: 'deployment-other',
      tenantId: input.tenantId,
    });

    await expect(
      service.verifyProcessDefinition({
        tenantId: input.tenantId,
        deploymentId: 'deployment-1',
        definitionId: 'definition-1',
      }),
    ).rejects.toMatchObject({
      kind: 'invalid_response',
      status: 200,
      retryable: false,
    });
  });
});
