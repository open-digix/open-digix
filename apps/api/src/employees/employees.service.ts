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
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  IdempotencyService,
  replayIdempotencyClaim,
} from '../idempotency/idempotency.service';
import type { IdempotencyScope } from '../idempotency/idempotency.types';
import { OptimisticVersionService } from '../versioning/optimistic-version.service';
import { EmployeesRepository } from './employees.repository';
import {
  EmployeeAccountLinkConflictError,
  EmployeeMembershipNotFoundError,
} from './employees.repository';
import type {
  CreateEmployeeBody,
  LinkEmployeeAccountBody,
  ListEmployeesQuery,
  UpdateEmployeeBody,
} from './employees.input';
import type {
  EmployeeHistory,
  EmployeeListResult,
  EmployeeRecord,
} from './employees.types';

const EMPLOYEE_FEATURE_ID = 'hr.employees';

@Injectable()
export class EmployeesService {
  constructor(
    private readonly repository: EmployeesRepository,
    private readonly idempotency: IdempotencyService,
    private readonly optimisticVersion: OptimisticVersionService,
  ) {}

  async create(input: {
    tenantId: string;
    applicationId: string;
    actorMembershipId: string;
    idempotencyKey: string;
    body: CreateEmployeeBody;
  }): Promise<EmployeeRecord> {
    await this.requireFeature(input.tenantId, input.applicationId);
    const scope = this.scope(
      input,
      'hr.employees.employees.create',
      input.idempotencyKey,
    );
    const payload = { applicationId: input.applicationId, ...input.body };
    const claim = await this.idempotency.claim(scope, payload);
    if (claim.kind === 'replay') {
      return replayIdempotencyClaim<EmployeeRecord>(claim);
    }

    try {
      const employee = await this.repository.create({
        tenantId: input.tenantId,
        applicationId: input.applicationId,
        createdByMembershipId: input.actorMembershipId,
        body: input.body,
      });
      if (!employee) {
        throw new ConflictException({
          error: {
            code: 'APP_VERSION_NOT_PUBLISHED',
            message: 'A published application version is required.',
          },
        });
      }
      await this.idempotency.complete(scope, payload, 201, employee);
      return employee;
    } catch (error) {
      const normalized = normalizeEmployeeError(error);
      await this.completeFailure(scope, payload, normalized);
      throw normalized;
    }
  }

  async list(input: {
    tenantId: string;
    applicationId: string;
    query: ListEmployeesQuery;
  }): Promise<EmployeeListResult> {
    await this.requireFeature(input.tenantId, input.applicationId);
    return this.repository.list(
      input.tenantId,
      input.applicationId,
      input.query,
    );
  }

  async get(input: {
    tenantId: string;
    applicationId: string;
    employeeId: string;
  }): Promise<EmployeeRecord> {
    await this.requireFeature(input.tenantId, input.applicationId);
    const employee = await this.repository.findById(
      input.tenantId,
      input.applicationId,
      input.employeeId,
    );
    if (!employee) {
      throw new NotFoundException({
        error: {
          code: 'EMPLOYEE_NOT_FOUND',
          message: 'The employee was not found in the selected application.',
        },
      });
    }
    return employee;
  }

  async history(input: {
    tenantId: string;
    applicationId: string;
    employeeId: string;
  }): Promise<EmployeeHistory> {
    await this.requireFeature(input.tenantId, input.applicationId);
    const employee = await this.repository.findById(
      input.tenantId,
      input.applicationId,
      input.employeeId,
    );
    if (!employee) {
      throw new NotFoundException({
        error: {
          code: 'EMPLOYEE_NOT_FOUND',
          message: 'The employee was not found in the selected application.',
        },
      });
    }
    return this.repository.history(
      input.tenantId,
      input.applicationId,
      input.employeeId,
    );
  }

  async update(input: {
    tenantId: string;
    applicationId: string;
    actorMembershipId: string;
    employeeId: string;
    idempotencyKey: string;
    body: UpdateEmployeeBody;
  }): Promise<EmployeeRecord> {
    await this.requireFeature(input.tenantId, input.applicationId);
    const scope = this.scope(
      input,
      'hr.employees.employees.update',
      input.idempotencyKey,
    );
    const payload = {
      applicationId: input.applicationId,
      employeeId: input.employeeId,
      ...input.body,
    };
    const claim = await this.idempotency.claim(scope, payload);
    if (claim.kind === 'replay') {
      return replayIdempotencyClaim<EmployeeRecord>(claim);
    }

    try {
      const employee = await this.optimisticVersion.update({
        expectedVersion: input.body.expectedVersion,
        updateIfVersionMatches: (expectedVersion) =>
          this.repository.updateIfVersionMatches({
            tenantId: input.tenantId,
            applicationId: input.applicationId,
            employeeId: input.employeeId,
            updatedByMembershipId: input.actorMembershipId,
            body: { ...input.body, expectedVersion },
          }),
        getCurrentVersion: () =>
          this.repository.currentVersion(
            input.tenantId,
            input.applicationId,
            input.employeeId,
          ),
      });
      await this.idempotency.complete(scope, payload, 200, employee);
      return employee;
    } catch (error) {
      const normalized = normalizeEmployeeError(error);
      await this.completeFailure(scope, payload, normalized);
      throw normalized;
    }
  }

  async linkExistingMembership(input: {
    tenantId: string;
    applicationId: string;
    actorMembershipId: string;
    employeeId: string;
    idempotencyKey: string;
    body: LinkEmployeeAccountBody;
  }): Promise<EmployeeRecord> {
    await this.requireFeature(input.tenantId, input.applicationId);
    const scope = this.scope(
      input,
      'hr.employees.employees.link_account',
      input.idempotencyKey,
    );
    const payload = {
      applicationId: input.applicationId,
      employeeId: input.employeeId,
      ...input.body,
    };
    const claim = await this.idempotency.claim(scope, payload);
    if (claim.kind === 'replay') {
      return replayIdempotencyClaim<EmployeeRecord>(claim);
    }

    try {
      const employee = await this.repository.linkExistingMembership({
        tenantId: input.tenantId,
        applicationId: input.applicationId,
        employeeId: input.employeeId,
        membershipId: input.body.membershipId,
        actorMembershipId: input.actorMembershipId,
        expectedVersion: input.body.expectedVersion,
      });
      if (!employee) {
        throw new NotFoundException({
          error: {
            code: 'EMPLOYEE_NOT_FOUND',
            message: 'The employee was not found in the selected application.',
          },
        });
      }
      await this.idempotency.complete(scope, payload, 200, employee);
      return employee;
    } catch (error) {
      const normalized = normalizeEmployeeError(error);
      await this.completeFailure(scope, payload, normalized);
      throw normalized;
    }
  }

  private async requireFeature(
    tenantId: string,
    applicationId: string,
  ): Promise<void> {
    const status = await this.repository.getPublishedFeatureStatus(
      tenantId,
      applicationId,
      EMPLOYEE_FEATURE_ID,
    );
    if (status === 'missing') {
      throw new ConflictException({
        error: {
          code: 'APP_VERSION_NOT_PUBLISHED',
          message: 'A published application version is required.',
        },
      });
    }
    if (status === 'disabled') {
      throw new ConflictException({
        error: {
          code: 'FEATURE_NOT_ENABLED',
          message:
            'The hr.employees feature is not enabled in the published application version.',
        },
      });
    }
  }

  private scope(
    input: {
      tenantId: string;
      applicationId: string;
      actorMembershipId: string;
    },
    action: string,
    idempotencyKey: string,
  ): IdempotencyScope {
    return {
      tenantId: input.tenantId,
      applicationId: input.applicationId,
      actorMembershipId: input.actorMembershipId,
      action,
      idempotencyKey,
    };
  }

  private async completeFailure(
    scope: IdempotencyScope,
    payload: unknown,
    error: unknown,
  ): Promise<void> {
    const exception = error as {
      getStatus?: () => number;
      getResponse?: () => unknown;
    };
    await this.idempotency.fail(
      scope,
      payload,
      exception.getStatus?.() ?? 500,
      exception.getResponse?.() ?? {
        error: { code: 'INTERNAL_ERROR', message: 'Request failed.' },
      },
    );
  }
}

function normalizeEmployeeError(error: unknown): unknown {
  if (error instanceof EmployeeMembershipNotFoundError) {
    return new NotFoundException({
      error: {
        code: 'MEMBERSHIP_NOT_FOUND',
        message: 'The active tenant membership was not found.',
      },
    });
  }
  if (error instanceof EmployeeAccountLinkConflictError) {
    const messages: Record<typeof error.reason, string> = {
      VERSION_CONFLICT: 'The employee was changed by another request.',
      ALREADY_LINKED: 'The employee is already linked to an account.',
      MEMBERSHIP_ALREADY_LINKED:
        'The selected membership is already linked to an employee.',
    };
    return new ConflictException({
      error: { code: error.reason, message: messages[error.reason] },
    });
  }
  const databaseError = error as { code?: string; constraint?: string };
  if (
    databaseError.code === '23505' &&
    databaseError.constraint === 'employee_records_tenant_app_code_unique'
  ) {
    return new ConflictException({
      error: {
        code: 'EMPLOYEE_CODE_TAKEN',
        message:
          'The employee code is already used in the selected application.',
      },
    });
  }
  return error;
}
