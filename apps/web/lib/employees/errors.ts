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

const MESSAGES: Record<string, string> = {
  EMPLOYEE_NOT_FOUND: "Không tìm thấy nhân viên trong ứng dụng này.",
  MEMBERSHIP_NOT_FOUND: "Không tìm thấy thành viên đang hoạt động trong doanh nghiệp.",
  MEMBERSHIP_ALREADY_LINKED: "Thành viên này đã liên kết với nhân viên khác.",
  ALREADY_LINKED: "Nhân viên đã có tài khoản liên kết.",
  EMPLOYEE_CODE_TAKEN: "Mã nhân viên đã tồn tại trong ứng dụng này.",
  VERSION_CONFLICT: "Dữ liệu nhân viên đã thay đổi. Vui lòng tải lại.",
  APP_VERSION_NOT_PUBLISHED: "Ứng dụng chưa có phiên bản được publish.",
  FEATURE_NOT_ENABLED: "Tính năng nhân sự chưa được bật trong ứng dụng.",
  EMPLOYEE_ACCOUNT_PROVISIONING_UNAVAILABLE: "Chức năng cấp tài khoản nhân viên chưa được cấu hình.",
  EMPLOYEE_ACCOUNT_PROVISIONING_FAILED: "Cấp tài khoản thất bại. Vui lòng thử lại.",
  EMPLOYEE_ACCOUNT_PROVISIONING_RECONCILIATION_REQUIRED: "Cấp tài khoản thất bại; quản trị viên cần kiểm tra lại trạng thái tài khoản.",
  APP_ROLE_NOT_FOUND: "Vai trò không hợp lệ trong ứng dụng này.",
  INVALID_EMPLOYEE_APPROVER: "Tài khoản của nhân viên không thể là người duyệt.",
  INVALID_EMPLOYEE_INPUT: "Thông tin nhân viên không hợp lệ. Vui lòng kiểm tra lại.",
  EMPLOYEE_WORK_EMAIL_REQUIRED: "Cần có email công việc trước khi tạo tài khoản.",
  FORBIDDEN: "Bạn không có quyền thực hiện thao tác này.",
  APP_PERMISSION_DENIED: "Bạn không có quyền thực hiện thao tác này.",
  APP_PERMISSION_REQUIRED: "Bạn không có quyền thực hiện thao tác này.",
  APP_ROLE_REQUIRED: "Bạn không có vai trò trong ứng dụng này.",
  ROLE_REQUIRED: "Bạn không có quyền thực hiện thao tác này.",
  TENANT_ACCESS_DENIED: "Bạn không có quyền truy cập doanh nghiệp này.",
  INVALID_EMPLOYEE_ID: "Mã nhân viên không đúng định dạng.",
  INVALID_LIMIT: "Giới hạn kết quả không hợp lệ.",
  IDEMPOTENCY_KEY_REQUIRED: "Yêu cầu thiếu khóa chống gửi trùng.",
  INVALID_EXPECTED_VERSION: "Phiên bản dữ liệu không hợp lệ.",
  VERSIONED_RESOURCE_NOT_FOUND: "Không tìm thấy nhân viên trong ứng dụng này.",
};

export function employeeErrorVi(code: unknown, fallback = "Không thể xử lý yêu cầu nhân viên."): string {
  return typeof code === "string" ? MESSAGES[code] ?? fallback : fallback;
}
