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

import type { ParsedIssueTarget } from "./issue-messages";

/**
 * Chọn phần tử `data-issue-field` cần viền đỏ cho một chỗ cần sửa trong Builder.
 * Trả null khi thẻ đó tự xử lý (vd. vai trò cụ thể đã có viền riêng).
 */
export function issueFieldSelector(target: ParsedIssueTarget): string | null {
  const sel = (key: string) => `[data-issue-field="${key}"]`;
  switch (target.tab) {
    case "features":
      return sel("features-list");
    case "roles":
      return target.roleIndex === undefined ? sel("roles-list") : null;
    case "pages": {
      const p = target.pageIndex;
      if (p === undefined) return sel("pages-add");
      if (target.componentIndex !== undefined) {
        return target.field
          ? sel(`page-${p}-comp-${target.componentIndex}-${target.field}`)
          : sel(`page-${p}-components`);
      }
      return sel(`page-${p}-${target.field ?? "label"}`);
    }
    default:
      return null;
  }
}

const COMPONENT_FIELD_HINTS: Record<string, string> = {
  visibleToRoles:
    'Chọn lại ở mục "Ai được thấy thành phần này?" (đang viền đỏ): chỉ giữ vai trò có quyền của thành phần.',
  action: "Chọn lại thao tác ở ô đang viền đỏ cho khớp với chức năng và tài nguyên.",
  featureId: "Chọn chức năng đang bật cho thành phần ở ô đang viền đỏ.",
  resource: "Chọn tài nguyên thuộc chức năng ở ô đang viền đỏ.",
  type: "Chọn loại thành phần mà chức năng hỗ trợ ở ô đang viền đỏ.",
  zone: "Trang 1 cột chỉ dùng Vùng chính: đổi vùng ở ô đang viền đỏ, hoặc chuyển trang sang 2 cột.",
  label: "Nhập lại tên ở ô đang viền đỏ.",
};

const PAGE_FIELD_HINTS: Record<string, string> = {
  label: "Nhập tên trang ở ô đang viền đỏ.",
  path: "Đường dẫn chỉ dùng chữ thường không dấu, số, gạch ngang; không trùng trang khác.",
  layout: "Chọn lại bố cục ở ô đang viền đỏ.",
  visibleToRoles:
    'Chọn lại ở mục "Ai được thấy trang này trên menu?" (đang viền đỏ).',
};

/**
 * Hướng dẫn sửa cụ thể cho từng loại chỗ cần sửa, hiện dưới lời nhắc "Cần sửa ở đây".
 */
export function issueFixHint(
  target: ParsedIssueTarget,
  pageLabels: readonly string[] = [],
): string {
  switch (target.tab) {
    case "features":
      return "Bật ít nhất 1 chức năng trong danh sách đang viền đỏ.";
    case "roles":
      if (target.roleIndex === undefined) {
        return 'Chọn một vai trò gợi ý hoặc bấm thêm vai trò mới ở danh sách đang viền đỏ.';
      }
      return target.field === "permissions"
        ? "Mở vai trò đang viền đỏ và bỏ tick quyền không còn thuộc chức năng đang bật."
        : "Sửa vai trò đang viền đỏ trong danh sách.";
    case "pages": {
      if (target.pageIndex === undefined) {
        return 'Bấm "+ Thêm trang" (đang viền đỏ) để tạo trang đầu tiên.';
      }
      const name = pageLabels[target.pageIndex];
      const pageText = name ? `trang "${name}"` : "trang này";
      if (target.componentIndex !== undefined) {
        return (
          (target.field && COMPONENT_FIELD_HINTS[target.field]) ||
          `Mở thành phần đang viền đỏ trong ${pageText} và sửa theo lời nhắc.`
        );
      }
      if (target.field === "components") {
        return `Ở ${pageText}, bấm "+ Thêm thành phần" trong khu đang viền đỏ để gắn bảng, biểu mẫu hoặc nút; hoặc xoá trang nếu không cần.`;
      }
      return (
        (target.field && PAGE_FIELD_HINTS[target.field]) ||
        `Sửa ${pageText} ở chỗ đang viền đỏ.`
      );
    }
    default:
      return "Sửa ở chỗ đang viền đỏ.";
  }
}
