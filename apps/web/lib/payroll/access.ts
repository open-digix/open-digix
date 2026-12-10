/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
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
