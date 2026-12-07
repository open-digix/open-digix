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

/**
 * Quyền hệ thống của ứng dụng (không thuộc chức năng nào trong catalog).
 * Backend chấp nhận các mã này trong bản nháp (BuilderPublishContextService) và
 * đồng bộ vào ACL khi xuất bản (#149).
 */
export interface SystemPermissionDef {
  permission: string;
  label: string;
  description: string;
}

export const SYSTEM_PERMISSIONS: readonly SystemPermissionDef[] = [
  {
    permission: "ai.ask",
    label: "Dùng trợ lý AI",
    description: "Hỏi trợ lý AI về dữ liệu và cấu hình của ứng dụng này.",
  },
  {
    permission: "ai.runtime_data.read",
    label: "Cho AI đọc dữ liệu nghiệp vụ",
    description: "Cho phép AI đọc dữ liệu động của ứng dụng khi có nguồn phù hợp.",
  },
  {
    permission: "ai.runtime_data.read_all",
    label: "Cho AI đọc toàn bộ dữ liệu nghiệp vụ",
    description: "Cho phép AI đọc các bản ghi trong phạm vi ứng dụng; nếu không có, AI chỉ đọc bản ghi do người dùng tạo.",
  },
  {
    permission: "ai.sources.manage",
    label: "Quản lý nguồn AI",
    description: "Chọn hoặc thu hồi nguồn tài liệu mà trợ lý AI được đọc.",
  },
  {
    permission: "ai.egress.manage",
    label: "Quản lý chính sách dữ liệu AI",
    description: "Cho phép quản trị tenant bật hoặc tắt từng loại dữ liệu gửi tới nhà cung cấp AI.",
  },
  {
    permission: "ai.write.propose",
    label: "Đề xuất thao tác bằng AI",
    description: "Cho phép trợ lý AI đề xuất thao tác thêm/sửa/xoá để người dùng xem trước và xác nhận.",
  },
  {
    permission: "ai.write.create",
    label: "AI tạo bản ghi",
    description: "Cho phép xác nhận đề xuất tạo bản ghi của AI (kèm quyền domain gốc).",
  },
  {
    permission: "ai.write.update",
    label: "AI sửa bản ghi",
    description: "Cho phép xác nhận đề xuất sửa bản ghi của AI (kèm quyền domain gốc).",
  },
  {
    permission: "ai.write.delete",
    label: "AI xoá mềm bản ghi",
    description: "Cho phép xác nhận đề xuất xoá mềm bản ghi của AI; luôn cần người phê duyệt thứ hai.",
  },
  {
    permission: "ai.write.receive",
    label: "AI nhập kho",
    description: "Cho phép xác nhận đề xuất nhập kho của AI; luôn cần người phê duyệt thứ hai.",
  },
  {
    permission: "ai.write.approve",
    label: "Phê duyệt thao tác AI",
    description: "Cho phép phê duyệt thao tác AI của người khác (không được tự duyệt).",
  },
  {
    permission: "ai.write.restore",
    label: "Hoàn tác / khôi phục thao tác AI",
    description: "Cho phép hoàn tác thao tác AI trong 15 phút hoặc khôi phục bản ghi đã xoá mềm trong 30 ngày.",
  },
  {
    permission: "share.manage",
    label: "Quản lý chia sẻ",
    description: "Cấu hình chia sẻ dữ liệu của ứng dụng sang ứng dụng khác.",
  },
];

const SYSTEM_PERMISSION_SET: ReadonlySet<string> = new Set(
  SYSTEM_PERMISSIONS.map((p) => p.permission),
);

export function isSystemPermission(permission: string): boolean {
  return SYSTEM_PERMISSION_SET.has(permission);
}

/** Tách quyền hệ thống khỏi danh sách quyền theo chức năng. */
export function splitSystemPermissions(permissions: readonly string[]): {
  feature: string[];
  system: string[];
} {
  const feature: string[] = [];
  const system: string[] = [];
  for (const p of permissions) {
    (isSystemPermission(p) ? system : feature).push(p);
  }
  return { feature, system };
}
