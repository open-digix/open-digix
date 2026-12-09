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
  BadRequestException,
  ConflictException,
  ForbiddenException,
  InternalServerErrorException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import {
  AuditAction,
  AuditResult,
} from '../audit/constants/audit-policy.constants';
import {
  IdempotencyService,
  replayIdempotencyClaim,
} from '../idempotency/idempotency.service';
import type { IdempotencyScope } from '../idempotency/idempotency.types';
import { OptimisticVersionService } from '../versioning/optimistic-version.service';
import {
  AppRoleManagementService,
  type ManagedAppRole,
} from '../identity/app-role-management.service';
import type { TenantContext } from '../identity/identity.types';
import {
  TenantMemberService,
  type CreatedTenantMember,
} from '../tenant-members/tenant-member.service';
import { EmployeesRepository } from './employees.repository';
import {
  EmployeeAccountLinkConflictError,
  EmployeeAssignmentConflictError,
  EmployeeMembershipNotFoundError,
} from './employees.repository';
import { AppAuthorizationService } from '../identity/app-authorization.service';
import {
  isFullEmployeeAccess,
  projectEmployee,
  projectEmployeeHistory,
  resolveEmployeeVisibility,
  type EmployeeHistoryResponse,
  type EmployeeListResponse,
  type EmployeeReadResponse,
} from './employee-view';
import type {
  CreateEmployeeBody,
  DeleteEmployeeBody,
  LinkEmployeeAccountBody,
  ListEmployeesQuery,
  ProvisionEmployeeAccountBody,
  UpdateEmployeeBody,
} from './employees.input';
import type { EmployeeRecord } from './employees.types';

const EMPLOYEE_FEATURE_ID = 'hr.employees';

@Injectable()
export class EmployeesService {
  private readonly logger = new Logger(EmployeesService.name);

  constructor(
    private readonly repository: EmployeesRepository,
    private readonly idempotency: IdempotencyService,
    private readonly optimisticVersion: OptimisticVersionService,
    private readonly authorization?: AppAuthorizationService,
    private readonly audit?: AuditService,
    private readonly tenantMembers?: TenantMemberService,
    private readonly appRoles?: AppRoleManagementService,
  ) {}

  async listApprovers(tenantId: string, applicationId: string) {
    await this.requireFeature(tenantId, applicationId);
    return { memberships: await this.repository.listActiveApprovers(tenantId) };
  }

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
            message: 'Ứng dụng chưa có phiên bản được publish.',
          },
        });
      }
      await this.recordAudit({
        tenantId: input.tenantId,
        actorMembershipId: input.actorMembershipId,
        action: AuditAction.EMPLOYEE_CREATED,
        resourceId: employee.id,
        metadata: {
          applicationId: input.applicationId,
          employeeCode: employee.employeeCode,
          employmentStatus: employee.employmentStatus,
          hasAccount: employee.accountMembershipId !== null,
        },
      });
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
    actorMembershipId?: string;
  }): Promise<EmployeeListResponse> {
    await this.requireFeature(input.tenantId, input.applicationId);
    const access = await this.readAccess(input);
    const full =
      !access || isFullEmployeeAccess(access.roleCodes, access.permissions);
    const result = await this.repository.list(
      input.tenantId,
      input.applicationId,
      input.query,
      full ? undefined : input.actorMembershipId,
    );
    if (full || !input.actorMembershipId) return result;
    return {
      ...result,
      items: result.items.flatMap((employee) => {
        const visibility = resolveEmployeeVisibility(
          employee,
          input.actorMembershipId as string,
        );
        return visibility ? [projectEmployee(employee, visibility)] : [];
      }),
    };
  }

  async get(input: {
    tenantId: string;
    applicationId: string;
    employeeId: string;
  }): Promise<EmployeeRecord>;
  async get(input: {
    tenantId: string;
    applicationId: string;
    employeeId: string;
    actorMembershipId: string;
  }): Promise<EmployeeReadResponse>;
  async get(input: {
    tenantId: string;
    applicationId: string;
    employeeId: string;
    actorMembershipId?: string;
  }): Promise<EmployeeReadResponse> {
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
          message: 'Không tìm thấy nhân viên trong ứng dụng này.',
        },
      });
    }
    return this.readResponse(employee, input);
  }

  async getByCode(input: {
    tenantId: string;
    applicationId: string;
    employeeCode: string;
    actorMembershipId: string;
  }): Promise<EmployeeRecord> {
    await this.requireFeature(input.tenantId, input.applicationId);
    if (!this.authorization) {
      throw new ForbiddenException('Employee authorization is unavailable.');
    }
    await this.authorization.requirePermission(
      {
        tenantId: input.tenantId,
        applicationId: input.applicationId,
        membershipId: input.actorMembershipId,
      },
      'hr.employees.employees.update',
    );
    const employee = await this.repository.findByCode(
      input.tenantId,
      input.applicationId,
      input.employeeCode,
    );
    if (!employee) {
      throw new NotFoundException({
        error: {
          code: 'EMPLOYEE_NOT_FOUND',
          message: 'Không tìm thấy nhân viên trong ứng dụng này.',
        },
      });
    }
    return employee;
  }

  async history(input: {
    tenantId: string;
    applicationId: string;
    employeeId: string;
    actorMembershipId?: string;
  }): Promise<EmployeeHistoryResponse> {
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
          message: 'Không tìm thấy nhân viên trong ứng dụng này.',
        },
      });
    }
    const access = await this.readAccess(input);
    if (
      !access ||
      isFullEmployeeAccess(access.roleCodes, access.permissions) ||
      !input.actorMembershipId
    ) {
      return this.repository.history(
        input.tenantId,
        input.applicationId,
        input.employeeId,
      );
    }
    this.requireRowAccess(employee, input.actorMembershipId);
    const history = await this.repository.history(
      input.tenantId,
      input.applicationId,
      input.employeeId,
    );
    return projectEmployeeHistory(history);
  }

  private async readAccess(input: {
    tenantId: string;
    applicationId: string;
    actorMembershipId?: string;
  }) {
    if (!this.authorization || !input.actorMembershipId) return null;
    return this.authorization.requireAppAccess({
      tenantId: input.tenantId,
      applicationId: input.applicationId,
      membershipId: input.actorMembershipId,
    });
  }

  private async readResponse(
    employee: EmployeeRecord,
    input: {
      tenantId: string;
      applicationId: string;
      actorMembershipId?: string;
    },
  ): Promise<EmployeeReadResponse> {
    if (!this.authorization || !input.actorMembershipId) return employee;
    const access = await this.authorization.requireAppAccess({
      tenantId: input.tenantId,
      applicationId: input.applicationId,
      membershipId: input.actorMembershipId,
    });
    if (isFullEmployeeAccess(access.roleCodes, access.permissions)) {
      return employee;
    }
    return projectEmployee(
      employee,
      this.requireRowAccess(employee, input.actorMembershipId),
    );
  }

  private requireRowAccess(
    employee: EmployeeRecord,
    actorMembershipId: string,
  ) {
    const visibility = resolveEmployeeVisibility(employee, actorMembershipId);
    if (!visibility) {
      throw new NotFoundException({
        error: {
          code: 'EMPLOYEE_NOT_FOUND',
          message: 'Không tìm thấy nhân viên trong ứng dụng này.',
        },
      });
    }
    return visibility;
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
      await this.recordAudit({
        tenantId: input.tenantId,
        actorMembershipId: input.actorMembershipId,
        action: AuditAction.EMPLOYEE_UPDATED,
        resourceId: input.employeeId,
        metadata: {
          applicationId: input.applicationId,
          changedKeys: employeeChangedKeys(input.body),
          lockVersion: employee.lockVersion,
          employmentStatus: employee.employmentStatus,
          hasAccount: employee.accountMembershipId !== null,
        },
      });
      await this.idempotency.complete(scope, payload, 200, employee);
      return employee;
    } catch (error) {
      const normalized = normalizeEmployeeError(error);
      await this.completeFailure(scope, payload, normalized);
      throw normalized;
    }
  }

  /**
   * Soft-delete an employee. There is no hard delete: the row is kept with
   * `deleted_at` set and excluded from reads. Optimistic locking and
   * idempotency follow the same pattern as update.
   */
  async softDelete(input: {
    tenantId: string;
    applicationId: string;
    actorMembershipId: string;
    employeeId: string;
    idempotencyKey: string;
    body: DeleteEmployeeBody;
  }): Promise<EmployeeRecord> {
    await this.requireFeature(input.tenantId, input.applicationId);
    const scope = this.scope(
      input,
      'hr.employees.employees.delete',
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
          this.repository.softDeleteIfVersionMatches({
            tenantId: input.tenantId,
            applicationId: input.applicationId,
            employeeId: input.employeeId,
            expectedVersion,
            deletedByMembershipId: input.actorMembershipId,
          }),
        getCurrentVersion: () =>
          this.repository.currentVersion(
            input.tenantId,
            input.applicationId,
            input.employeeId,
          ),
      });
      await this.recordAudit({
        tenantId: input.tenantId,
        actorMembershipId: input.actorMembershipId,
        action: AuditAction.EMPLOYEE_DELETED,
        resourceId: input.employeeId,
        metadata: {
          applicationId: input.applicationId,
          employeeCode: employee.employeeCode,
          lockVersion: employee.lockVersion,
          reason: input.body.reason,
        },
      });
      await this.idempotency.complete(scope, payload, 200, employee);
      return employee;
    } catch (error) {
      const normalized = normalizeEmployeeError(error);
      await this.completeFailure(scope, payload, normalized);
      throw normalized;
    }
  }

  /** Restore a soft-deleted employee (AI undo within the restore window). */
  async restore(input: {
    tenantId: string;
    applicationId: string;
    actorMembershipId: string;
    employeeId: string;
    idempotencyKey: string;
  }): Promise<EmployeeRecord> {
    await this.requireFeature(input.tenantId, input.applicationId);
    const scope = this.scope(
      input,
      'hr.employees.employees.delete',
      input.idempotencyKey,
    );
    const payload = {
      applicationId: input.applicationId,
      employeeId: input.employeeId,
    };
    const claim = await this.idempotency.claim(scope, payload);
    if (claim.kind === 'replay') {
      return replayIdempotencyClaim<EmployeeRecord>(claim);
    }

    try {
      const employee = await this.repository.restoreIfDeleted({
        tenantId: input.tenantId,
        applicationId: input.applicationId,
        employeeId: input.employeeId,
      });
      if (!employee) {
        throw new NotFoundException({
          error: {
            code: 'EMPLOYEE_NOT_FOUND',
            message: 'Không tìm thấy nhân viên đã bị xóa trong ứng dụng này.',
          },
        });
      }
      await this.recordAudit({
        tenantId: input.tenantId,
        actorMembershipId: input.actorMembershipId,
        action: AuditAction.EMPLOYEE_RESTORED,
        resourceId: input.employeeId,
        metadata: {
          applicationId: input.applicationId,
          employeeCode: employee.employeeCode,
          lockVersion: employee.lockVersion,
        },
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
            message: 'Không tìm thấy nhân viên trong ứng dụng này.',
          },
        });
      }
      await this.recordAudit({
        tenantId: input.tenantId,
        actorMembershipId: input.actorMembershipId,
        action: AuditAction.EMPLOYEE_ACCOUNT_LINKED,
        resourceId: employee.id,
        metadata: {
          applicationId: input.applicationId,
          membershipId: input.body.membershipId,
          lockVersion: employee.lockVersion,
        },
      });
      await this.idempotency.complete(scope, payload, 200, employee);
      return employee;
    } catch (error) {
      const normalized = normalizeEmployeeError(error);
      await this.completeFailure(scope, payload, normalized);
      throw normalized;
    }
  }

  async provisionAccount(input: {
    context: TenantContext;
    applicationId: string;
    actorMembershipId: string;
    employeeId: string;
    idempotencyKey: string;
    body: ProvisionEmployeeAccountBody;
  }): Promise<{
    employee: EmployeeRecord;
    membership: CreatedTenantMember['member'];
    appRole: ManagedAppRole;
    username: string;
    temporaryPassword: string | null;
  }> {
    const tenantId = input.context.membership.tenant.id;
    const tenantMembers = this.tenantMembers;
    const appRoles = this.appRoles;
    if (!tenantMembers || !appRoles) {
      throw new InternalServerErrorException({
        error: {
          code: 'EMPLOYEE_ACCOUNT_PROVISIONING_UNAVAILABLE',
          message: 'Chức năng cấp tài khoản nhân viên chưa được cấu hình.',
        },
      });
    }
    await this.requireFeature(tenantId, input.applicationId);
    const scope = this.scope(
      {
        tenantId,
        applicationId: input.applicationId,
        actorMembershipId: input.actorMembershipId,
      },
      'hr.employees.employees.provision_account',
      input.idempotencyKey,
    );
    const payload = {
      applicationId: input.applicationId,
      employeeId: input.employeeId,
      ...input.body,
    };
    const claim = await this.idempotency.claim(scope, payload);
    if (claim.kind === 'replay') {
      return replayIdempotencyClaim(claim);
    }

    let createdMember: CreatedTenantMember | undefined;
    let assignedRole: ManagedAppRole | undefined;
    try {
      const employee = await this.repository.findById(
        tenantId,
        input.applicationId,
        input.employeeId,
      );
      if (!employee) {
        throw new NotFoundException({
          error: {
            code: 'EMPLOYEE_NOT_FOUND',
            message: 'Không tìm thấy nhân viên trong ứng dụng này.',
          },
        });
      }
      if (employee.accountMembershipId) {
        throw new ConflictException({
          error: {
            code: 'ALREADY_LINKED',
            message: 'Nhân viên đã có tài khoản liên kết.',
          },
        });
      }

      const email = input.body.email ?? employee.workEmail;
      if (!email) {
        throw new BadRequestException({
          error: {
            code: 'EMPLOYEE_WORK_EMAIL_REQUIRED',
            message: 'Cần có email công việc trước khi tạo tài khoản.',
          },
        });
      }
      const names = employeeNameParts(
        employee.fullName,
        input.body.firstName,
        input.body.lastName,
      );
      if (!input.context.membership.roles.includes('tenant_admin')) {
        throw new ForbiddenException({
          error: {
            code: 'FORBIDDEN',
            message: 'Bạn không có quyền gán vai trò ứng dụng.',
          },
        });
      }
      const roles = await appRoles.listRoles(tenantId, input.applicationId);
      if (!roles.some((role) => role.code === input.body.roleCode)) {
        throw new BadRequestException({
          error: {
            code: 'APP_ROLE_NOT_FOUND',
            message: 'Vai trò không hợp lệ trong ứng dụng này.',
          },
        });
      }
      createdMember = await tenantMembers.create(input.context, {
        firstName: names.firstName,
        lastName: names.lastName,
        email,
        username: input.body.username,
        role: 'member',
      });
      assignedRole = await appRoles.assign({
        tenantId,
        applicationId: input.applicationId,
        membershipId: createdMember.member.membershipId,
        roleCode: input.body.roleCode,
        assignedByMembershipId: input.actorMembershipId,
      });
      const linkedEmployee = await this.linkExistingMembership({
        tenantId,
        applicationId: input.applicationId,
        actorMembershipId: input.actorMembershipId,
        employeeId: input.employeeId,
        idempotencyKey: `${input.idempotencyKey}:link`,
        body: {
          membershipId: createdMember.member.membershipId,
          expectedVersion: input.body.expectedVersion,
        },
      });
      const result = {
        employee: linkedEmployee,
        membership: createdMember.member,
        appRole: assignedRole,
        username: createdMember.username,
        temporaryPassword: createdMember.temporaryPassword,
      };
      // Never persist the temporary credential in idempotency_keys. It is only
      // returned to the original caller and cannot be recovered from a replay.
      await this.idempotency.complete(scope, payload, 201, {
        ...result,
        temporaryPassword: null,
      });
      return result;
    } catch (error) {
      let reconciliationRequired = false;
      if (assignedRole) {
        try {
          await appRoles.revoke({
            tenantId,
            applicationId: input.applicationId,
            membershipId: assignedRole.membershipId,
            roleCode: assignedRole.roleCode,
            assignedByMembershipId: input.actorMembershipId,
          });
        } catch (revokeError) {
          reconciliationRequired = true;
          this.logger.error(
            `employee_account_provisioning_role_revoke_failed membership=${assignedRole.membershipId}`,
            revokeError instanceof Error ? revokeError.stack : undefined,
          );
        }
      }
      if (createdMember) {
        try {
          await tenantMembers.compensateCreatedMember(
            input.context,
            createdMember.member.membershipId,
          );
        } catch (compensationError) {
          reconciliationRequired = true;
          this.logger.error(
            `employee_account_provisioning_compensation_failed membership=${createdMember.member.membershipId}`,
            compensationError instanceof Error
              ? compensationError.stack
              : undefined,
          );
        }
      }
      const normalized = reconciliationRequired
        ? new ConflictException({
            error: {
              code: 'EMPLOYEE_ACCOUNT_PROVISIONING_RECONCILIATION_REQUIRED',
              message:
                'Cấp tài khoản thất bại; quản trị viên cần kiểm tra lại trạng thái tài khoản.',
            },
          })
        : normalizeEmployeeError(error);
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
          message: 'Ứng dụng chưa có phiên bản được publish.',
        },
      });
    }
    if (status === 'disabled') {
      throw new ConflictException({
        error: {
          code: 'FEATURE_NOT_ENABLED',
          message: 'Tính năng nhân sự chưa được bật trong ứng dụng.',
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
        error: { code: 'INTERNAL_ERROR', message: 'Yêu cầu xử lý thất bại.' },
      },
    );
  }

  private async recordAudit(input: {
    tenantId: string;
    actorMembershipId: string;
    action: string;
    resourceId: string;
    metadata: Record<string, unknown>;
  }): Promise<void> {
    if (!this.audit) return;
    try {
      await this.audit.record({
        tenantId: input.tenantId,
        actorMembershipId: input.actorMembershipId,
        action: input.action,
        resourceType: 'employee',
        resourceId: input.resourceId,
        result: AuditResult.SUCCESS,
        metadata: input.metadata,
      });
    } catch (error) {
      // Auditing must not turn a committed employee mutation into a retryable
      // business failure. The audit service already removes unsafe metadata.
      this.logger.warn(
        `employee_audit_failed action=${input.action} resource=${input.resourceId}`,
        error instanceof Error ? error.stack : undefined,
      );
    }
  }
}

function employeeChangedKeys(body: UpdateEmployeeBody): string[] {
  return Object.keys(body).filter((key) => key !== 'expectedVersion');
}

function employeeNameParts(
  fullName: string,
  firstName?: string,
  lastName?: string,
): { firstName: string; lastName: string } {
  if (firstName && lastName) return { firstName, lastName };
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  const derivedFirstName = parts.pop() ?? fullName.trim();
  return {
    firstName: firstName ?? derivedFirstName,
    lastName: lastName ?? (parts.join(' ') || derivedFirstName),
  };
}

function normalizeEmployeeError(error: unknown): unknown {
  if (error instanceof ConflictException) {
    const response = error.getResponse() as {
      error?: {
        code?: string;
        expectedVersion?: number;
        currentVersion?: number;
      };
    };
    if (response.error?.code === 'VERSION_CONFLICT') {
      return new ConflictException({
        error: {
          ...response.error,
          code: 'VERSION_CONFLICT',
          message: 'Dữ liệu nhân viên đã thay đổi. Vui lòng tải lại.',
        },
      });
    }
  }
  if (error instanceof NotFoundException) {
    const response = error.getResponse() as { error?: { code?: string } };
    if (response.error?.code === 'VERSIONED_RESOURCE_NOT_FOUND') {
      return new NotFoundException({
        error: {
          code: 'EMPLOYEE_NOT_FOUND',
          message: 'Không tìm thấy nhân viên trong ứng dụng này.',
        },
      });
    }
  }
  if (error instanceof EmployeeAssignmentConflictError) {
    return new ConflictException({
      error: {
        code: 'ASSIGNMENT_EFFECTIVE_DATE_CONFLICT',
        message: 'Ngày hiệu lực phân công mới không hợp lệ.',
      },
    });
  }
  if (error instanceof EmployeeMembershipNotFoundError) {
    return new NotFoundException({
      error: {
        code: 'MEMBERSHIP_NOT_FOUND',
        message: 'Không tìm thấy thành viên đang hoạt động trong doanh nghiệp.',
      },
    });
  }
  if (error instanceof EmployeeAccountLinkConflictError) {
    const messages: Record<typeof error.reason, string> = {
      VERSION_CONFLICT: 'Dữ liệu nhân viên đã thay đổi. Vui lòng tải lại.',
      ALREADY_LINKED: 'Nhân viên đã có tài khoản liên kết.',
      MEMBERSHIP_ALREADY_LINKED:
        'Thành viên này đã liên kết với nhân viên khác.',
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
        message: 'Mã nhân viên đã tồn tại trong ứng dụng này.',
      },
    });
  }
  return error;
}
