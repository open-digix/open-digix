/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import type { StartingPoint } from "./types";

/** Nhãn hiển thị của lối vào khởi tạo app, dùng chung cho wizard, tóm tắt và Builder. */
export function startingPointLabel(startingPoint: StartingPoint | string | null | undefined): string {
  switch (startingPoint) {
    case "erp":
      return "Bắt đầu với ERP";
    case "crm":
      return "Bắt đầu với CRM";
    case "hr":
      return "Bắt đầu với HR";
    case "blank":
      return "Tạo từ trống";
    default:
      // App tạo trước khi có bước chọn lối vào: không có thông tin này.
      return "Chưa chọn lối vào";
  }
}
