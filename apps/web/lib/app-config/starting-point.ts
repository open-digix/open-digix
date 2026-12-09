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
