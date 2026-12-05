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

import type { PayrollAccess } from "./types";

export type PayrollPermission =
  | "rules.read"
  | "rules.create"
  | "rules.approve"
  | "periods.read"
  | "periods.create"
  | "inputs.read"
  | "inputs.import"
  | "runs.read"
  | "runs.compute"
  | "runs.submit"
  | "runs.approve"
  | "runs.reject"
  | "payslips.read";

/**
 * Chỉ dùng để ẩn/hiện nút; máy chủ vẫn kiểm tra quyền ở mọi lệnh.
 * `access` chưa có (đang tải) thì coi như chưa có quyền.
 */
export function canPayroll(
  access: PayrollAccess | null | undefined,
  permission: PayrollPermission,
): boolean {
  return Boolean(access?.permissions.includes(`hr.payroll.${permission}`));
}
