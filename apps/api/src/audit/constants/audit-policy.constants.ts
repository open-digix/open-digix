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

/** Các hành động cần ghi vào nhật ký kiểm toán. */
export const AuditAction = {
  // Người dùng đăng nhập.
  AUTH_LOGIN: 'auth.login',
  // Người dùng đăng xuất.
  AUTH_LOGOUT: 'auth.logout',
  // Yêu cầu xác thực bị từ chối.
  AUTH_DENIED: 'auth.denied',
  // Yêu cầu truy cập tài nguyên bị từ chối.
  ACCESS_DENIED: 'access.denied',
  // Vai trò được gán cho thành viên.
  ROLE_ASSIGNED: 'rbac.role.assigned',
  // Vai trò bị thu hồi khỏi thành viên.
  ROLE_REVOKED: 'rbac.role.revoked',
  // Ứng dụng mới được tạo.
  APP_CREATED: 'application.created',
  // Cấu hình ứng dụng trong builder được cập nhật.
  CONFIG_UPDATED: 'builder.config.updated',
  // Phiên bản ứng dụng được xuất bản.
  APP_PUBLISHED: 'app.published',
  // Một bước trong quy trình được ra quyết định.
  WORKFLOW_DECIDED: 'workflow.decided',
  // Yêu cầu mua được tạo.
  PURCHASE_REQUEST_CREATED: 'purchase_request.created',
  // Trạng thái yêu cầu mua được thay đổi.
  PURCHASE_REQUEST_STATUS_CHANGED: 'purchase_request.status_changed',
  SHARE_CREATED: 'app_share.created',
  SHARE_UPDATED: 'app_share.updated',
  SHARE_REVOKED: 'app_share.revoked',
  SHARE_ACCESSED: 'app_share.accessed',
  AI_SOURCE_SELECTED: 'ai.source.selected',
  AI_SOURCE_REVOKED: 'ai.source.revoked',
  AI_SOURCE_GRANT_CREATED: 'ai.source_grant.created',
  AI_SOURCE_GRANT_REVOKED: 'ai.source_grant.revoked',
  AI_MATERIAL_LINK_CREATED: 'ai.material_link.created',
  AI_MATERIAL_LINK_REVOKED: 'ai.material_link.revoked',
  // Quản trị doanh nghiệp thêm thành viên mới (mật khẩu tạm).
  TENANT_MEMBER_CREATED: 'tenant.member.created',
  // Thành viên doanh nghiệp bị khóa, mở lại hoặc gỡ.
  TENANT_MEMBER_STATUS_CHANGED: 'tenant.member.status_changed',
  // Quản trị đặt lại mật khẩu tạm cho thành viên.
  TENANT_MEMBER_PASSWORD_RESET: 'tenant.member.password_reset',
  AI_ASK: 'ai.ask',
  AI_SUGGEST_WORKFLOW: 'ai.suggest_workflow',
  AI_WRITE_PROPOSE: 'ai.write.propose',
  AI_WRITE_CONFIRM: 'ai.write.confirm',
  AI_WRITE_EXECUTE: 'ai.write.execute',
  AI_WRITE_APPROVE: 'ai.write.approve',
  AI_WRITE_REJECT: 'ai.write.reject',
  AI_WRITE_CANCEL: 'ai.write.cancel',
  AI_WRITE_RESTORE: 'ai.write.restore',
  AI_WRITE_FAILED: 'ai.write.failed',
  EMPLOYEE_CREATED: 'employee.created',
  EMPLOYEE_UPDATED: 'employee.updated',
  EMPLOYEE_ACCOUNT_LINKED: 'employee.account_linked',
  EMPLOYEE_DELETED: 'employee.deleted',
  EMPLOYEE_RESTORED: 'employee.restored',
} as const;

export type AuditActionType = (typeof AuditAction)[keyof typeof AuditAction];

/** Kết quả xử lý của hành động được ghi nhận. */
export const AuditResult = {
  // Hành động hoàn tất thành công.
  SUCCESS: 'success',
  // Hành động bị từ chối theo chính sách hoặc quyền truy cập.
  DENIED: 'denied',
  // Hành động thất bại do lỗi xử lý.
  FAILED: 'failed',
} as const;

export type AuditResultType = (typeof AuditResult)[keyof typeof AuditResult];

/**
 * Key metadata được phép lưu theo từng action.
 * Lưu ý: KHÔNG thêm token, password, secret, cookie, raw body, hay PII không cần thiết.
 */
export const METADATA_ALLOWLIST: Record<string, readonly string[]> = {
  // Các key mặc định cho action không có cấu hình riêng.
  default: ['correlationId', 'reasonCode', 'ip', 'userAgent', 'path', 'method'],
  [AuditAction.AI_ASK]: ['status', 'citationCount', 'durationMs'],
  // Không lưu mật khẩu tạm, email hay tên người dùng.
  [AuditAction.TENANT_MEMBER_CREATED]: ['targetMembershipId', 'roleCode'],
  [AuditAction.TENANT_MEMBER_STATUS_CHANGED]: [
    'targetMembershipId',
    'fromStatus',
    'toStatus',
  ],
  [AuditAction.TENANT_MEMBER_PASSWORD_RESET]: ['targetMembershipId'],
  [AuditAction.AI_SUGGEST_WORKFLOW]: ['status', 'citationCount', 'durationMs'],
  // AI write audit: proposal id, tool, domain, operation, status only.
  // Never the instruction, payload content or secrets.
  [AuditAction.AI_WRITE_PROPOSE]: [
    'proposalId',
    'tool',
    'domain',
    'operation',
    'targetId',
    'status',
  ],
  [AuditAction.AI_WRITE_CONFIRM]: [
    'proposalId',
    'tool',
    'domain',
    'operation',
    'targetId',
    'status',
  ],
  [AuditAction.AI_WRITE_EXECUTE]: [
    'proposalId',
    'tool',
    'domain',
    'operation',
    'targetId',
    'status',
    'resultRecordId',
  ],
  [AuditAction.AI_WRITE_APPROVE]: [
    'proposalId',
    'tool',
    'domain',
    'operation',
    'targetId',
    'status',
  ],
  [AuditAction.AI_WRITE_REJECT]: [
    'proposalId',
    'tool',
    'domain',
    'operation',
    'targetId',
    'status',
    'reason',
  ],
  [AuditAction.AI_WRITE_CANCEL]: [
    'proposalId',
    'tool',
    'domain',
    'operation',
    'targetId',
    'status',
  ],
  [AuditAction.AI_WRITE_RESTORE]: [
    'proposalId',
    'tool',
    'domain',
    'operation',
    'targetId',
    'status',
  ],
  [AuditAction.AI_WRITE_FAILED]: [
    'proposalId',
    'tool',
    'domain',
    'operation',
    'targetId',
    'status',
    'errorCode',
  ],
  [AuditAction.EMPLOYEE_CREATED]: [
    'applicationId',
    'employeeCode',
    'employmentStatus',
    'hasAccount',
  ],
  [AuditAction.EMPLOYEE_UPDATED]: [
    'applicationId',
    'changedKeys',
    'lockVersion',
    'employmentStatus',
    'hasAccount',
  ],
  [AuditAction.EMPLOYEE_ACCOUNT_LINKED]: [
    'applicationId',
    'membershipId',
    'lockVersion',
  ],
  [AuditAction.EMPLOYEE_DELETED]: [
    'applicationId',
    'employeeCode',
    'lockVersion',
    'reason',
  ],
  [AuditAction.EMPLOYEE_RESTORED]: [
    'applicationId',
    'employeeCode',
    'lockVersion',
  ],
  // Chỉ lưu thông tin nhà cung cấp đăng nhập và ngữ cảnh cần thiết.
  [AuditAction.AUTH_LOGIN]: ['correlationId', 'provider', 'reasonCode', 'ip'],
  // Chỉ lưu mã liên kết yêu cầu và IP khi đăng xuất.
  [AuditAction.AUTH_LOGOUT]: ['correlationId', 'ip'],
  // Lưu lý do và ngữ cảnh của yêu cầu xác thực bị từ chối.
  [AuditAction.AUTH_DENIED]: [
    'correlationId',
    'reasonCode',
    'ip',
    'path',
    'method',
  ],
  // Lưu quyền yêu cầu, tài nguyên và ngữ cảnh truy cập bị từ chối.
  [AuditAction.ACCESS_DENIED]: [
    'correlationId',
    'reasonCode',
    'requiredPermission',
    'resourceType',
    'resourceId',
    'path',
    'method',
  ],
  // Lưu thành viên, vai trò và phạm vi được gán.
  [AuditAction.ROLE_ASSIGNED]: [
    'correlationId',
    'targetMembershipId',
    'roleCode',
    'scope',
  ],
  // Lưu thành viên, vai trò và phạm vi bị thu hồi.
  [AuditAction.ROLE_REVOKED]: [
    'correlationId',
    'targetMembershipId',
    'roleCode',
    'scope',
  ],
  [AuditAction.APP_CREATED]: ['appId', 'source', 'correlationId'],
  // Lưu cấu hình, phiên bản và các key đã thay đổi.
  [AuditAction.CONFIG_UPDATED]: [
    'correlationId',
    'appId',
    'configId',
    'version',
    'changedKeys',
  ],
  // Lưu ứng dụng, phiên bản và môi trường xuất bản.
  [AuditAction.APP_PUBLISHED]: [
    'correlationId',
    'appId',
    'versionId',
    'version',
    'environment',
  ],
  // Lưu bước quy trình, quyết định và mã lý do.
  [AuditAction.WORKFLOW_DECIDED]: [
    'correlationId',
    'workflowId',
    'instanceId',
    'stepId',
    'decision',
    'reasonCode',
  ],
  [AuditAction.PURCHASE_REQUEST_CREATED]: ['applicationVersionId'],
  [AuditAction.PURCHASE_REQUEST_STATUS_CHANGED]: [
    'applicationVersionId',
    'fromStatus',
    'toStatus',
    'reasonCode',
  ],
  [AuditAction.SHARE_CREATED]: [
    'sourceAppId',
    'targetAppId',
    'resourceType',
    'revision',
  ],
  [AuditAction.SHARE_UPDATED]: [
    'sourceAppId',
    'targetAppId',
    'resourceType',
    'revision',
  ],
  [AuditAction.SHARE_REVOKED]: [
    'sourceAppId',
    'targetAppId',
    'resourceType',
    'revision',
  ],
  [AuditAction.SHARE_ACCESSED]: [
    'sourceAppId',
    'targetAppId',
    'resourceType',
    'action',
    'revision',
  ],
  [AuditAction.AI_SOURCE_SELECTED]: ['sourceId', 'applicationVersionId'],
  [AuditAction.AI_SOURCE_REVOKED]: ['sourceId', 'authRevision'],
  [AuditAction.AI_SOURCE_GRANT_CREATED]: [
    'sourceId',
    'sourceAppId',
    'targetAppId',
    'targetVersionId',
    'shareId',
    'revision',
  ],
  [AuditAction.AI_SOURCE_GRANT_REVOKED]: [
    'sourceId',
    'sourceAppId',
    'targetAppId',
    'shareId',
    'revision',
  ],
  [AuditAction.AI_MATERIAL_LINK_CREATED]: [
    'sourceId',
    'materialId',
    'applicationId',
  ],
  [AuditAction.AI_MATERIAL_LINK_REVOKED]: [
    'sourceId',
    'materialId',
    'applicationId',
  ],
};
