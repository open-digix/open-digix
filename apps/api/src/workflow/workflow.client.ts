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

import { Inject, Injectable } from '@nestjs/common';
import type { WorkflowConfig } from './workflow.config';
import { WORKFLOW_CONFIG } from './workflow.constants';

export type WorkflowRequestMethod = 'GET' | 'POST' | 'PUT' | 'DELETE';
export type WorkflowRequestErrorKind =
  'http' | 'network' | 'timeout' | 'invalid_response';

export interface WorkflowRequestOptions {
  method?: WorkflowRequestMethod;
  query?: URLSearchParams;
  json?: unknown;
  form?: FormData;
  responseType?: 'json' | 'empty';
}

export class WorkflowRequestError extends Error {
  constructor(
    message: string,
    readonly kind: WorkflowRequestErrorKind,
    readonly status: number | undefined,
    readonly retryable: boolean,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = WorkflowRequestError.name;
  }
}

function validatePath(path: string): void {
  const segments = path.split('/');
  if (
    !path.startsWith('/') ||
    path.startsWith('//') ||
    path.includes('?') ||
    path.includes('#') ||
    segments.includes('.') ||
    segments.includes('..')
  ) {
    throw new Error(
      'Workflow request path must be an absolute path without origin, query, fragment, or traversal segments',
    );
  }
}

function isTimeout(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }

  const name = (error as { name?: unknown }).name;
  return name === 'TimeoutError' || name === 'AbortError';
}

@Injectable()
export class WorkflowClient {
  private readonly authorization: string;

  constructor(
    @Inject(WORKFLOW_CONFIG) private readonly config: WorkflowConfig,
  ) {
    this.authorization = `Basic ${Buffer.from(
      `${config.username}:${config.password}`,
      'utf8',
    ).toString('base64')}`;
  }

  async request<T>(
    path: string,
    options: WorkflowRequestOptions = {},
  ): Promise<T> {
    validatePath(path);

    if (options.json !== undefined && options.form !== undefined) {
      throw new Error(
        'Workflow request cannot contain both JSON and form data',
      );
    }

    const query = options.query?.toString();
    const url = `${this.config.baseUrl}${path}${query ? `?${query}` : ''}`;
    const headers: Record<string, string> = {
      accept: 'application/json',
      authorization: this.authorization,
    };
    let body: BodyInit | undefined;

    if (options.json !== undefined) {
      headers['content-type'] = 'application/json';
      body = JSON.stringify(options.json);
    } else if (options.form !== undefined) {
      body = options.form;
    }

    let response: Response;
    try {
      response = await fetch(url, {
        method: options.method ?? 'GET',
        headers,
        body,
        signal: AbortSignal.timeout(this.config.timeoutMs),
      });
    } catch (error) {
      if (isTimeout(error)) {
        throw new WorkflowRequestError(
          'Workflow request timed out',
          'timeout',
          undefined,
          true,
          { cause: error },
        );
      }

      throw new WorkflowRequestError(
        'Workflow service could not be reached',
        'network',
        undefined,
        true,
        { cause: error },
      );
    }

    if (!response.ok) {
      throw new WorkflowRequestError(
        `Workflow request failed with HTTP ${response.status}`,
        'http',
        response.status,
        response.status === 408 ||
          response.status === 429 ||
          response.status >= 500,
      );
    }

    if (response.status === 204 || options.responseType === 'empty') {
      return undefined as T;
    }

    try {
      return (await response.json()) as T;
    } catch (error) {
      throw new WorkflowRequestError(
        'Workflow service returned an invalid JSON response',
        'invalid_response',
        response.status,
        false,
        { cause: error },
      );
    }
  }
}
