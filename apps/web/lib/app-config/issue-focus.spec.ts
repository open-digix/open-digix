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

import { describe, expect, it } from "vitest";
import { issueFieldSelector, issueFixHint } from "./issue-focus";
import { parseIssuePath } from "./issue-messages";

describe("issueFieldSelector", () => {
  it("trang chua co thanh phan -> vien khu thanh phan cua trang", () => {
    expect(issueFieldSelector(parseIssuePath("/pages/1/components"))).toBe(
      '[data-issue-field="page-1-components"]',
    );
  });

  it("chua co trang -> vien nut Them trang", () => {
    expect(issueFieldSelector(parseIssuePath("/pages"))).toBe('[data-issue-field="pages-add"]');
  });

  it("loi o truong cua thanh phan -> vien dung truong do", () => {
    expect(issueFieldSelector(parseIssuePath("/pages/0/components/2/visibleToRoles"))).toBe(
      '[data-issue-field="page-0-comp-2-visibleToRoles"]',
    );
  });

  it("chua co vai tro / chuc nang -> vien danh sach tuong ung", () => {
    expect(issueFieldSelector(parseIssuePath("/roles"))).toBe('[data-issue-field="roles-list"]');
    expect(issueFieldSelector(parseIssuePath("/features"))).toBe(
      '[data-issue-field="features-list"]',
    );
  });
});

describe("issueFixHint", () => {
  it("huong dan theo tung truong hop", () => {
    expect(issueFixHint(parseIssuePath("/pages/1/components"), ["Trang 1", "Trang 2"])).toContain(
      'Ở trang "Trang 2", bấm "+ Thêm thành phần"',
    );
    expect(issueFixHint(parseIssuePath("/pages"))).toContain('"+ Thêm trang"');
    expect(issueFixHint(parseIssuePath("/roles"))).toContain("vai trò gợi ý");
    expect(issueFixHint(parseIssuePath("/features"))).toContain("Bật ít nhất 1 chức năng");
    expect(issueFixHint(parseIssuePath("/pages/0/components/2/visibleToRoles"))).toContain(
      "Ai được thấy thành phần này?",
    );
    expect(issueFixHint(parseIssuePath("/pages/0/components/2/zone"))).toContain("Vùng chính");
  });
});
