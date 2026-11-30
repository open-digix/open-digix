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

import { describe, it, expect } from "vitest";
import {
  formatDateVi,
  renderMembershipText,
  getNextStage,
  getMaterialsSummary,
  COLUMN_LABELS,
  STAGE_LABELS,
  REQUEST_STATUS_CONFIG,
} from "./display";

describe("Unified Display Layer", () => {
  describe("Nhãn không có dấu hai chấm (Issue #108 Item 22)", () => {
    it("mọi nhãn cột trong COLUMN_LABELS không kết thúc bằng dấu hai chấm", () => {
      for (const label of Object.values(COLUMN_LABELS)) {
        expect(label.endsWith(":")).toBe(false);
        expect(label.endsWith("：")).toBe(false);
      }
    });

    it("mọi nhãn giai đoạn trong STAGE_LABELS không chứa dấu hai chấm", () => {
      for (const label of Object.values(STAGE_LABELS)) {
        expect(label.includes(":")).toBe(false);
      }
    });

    it("mọi nhãn trạng thái trong REQUEST_STATUS_CONFIG không chứa dấu hai chấm", () => {
      for (const cfg of Object.values(REQUEST_STATUS_CONFIG)) {
        expect(cfg.label.includes(":")).toBe(false);
      }
    });
  });

  describe("Nhãn trạng thái và giai đoạn tiếng Việt", () => {
    it("ánh xạ đúng 4 trạng thái yêu cầu mua hàng B07", () => {
      expect(REQUEST_STATUS_CONFIG.draft.label).toBe("Nháp");
      expect(REQUEST_STATUS_CONFIG.submitted.label).toBe("Chờ duyệt");
      expect(REQUEST_STATUS_CONFIG.approved.label).toBe("Đã duyệt");
      expect(REQUEST_STATUS_CONFIG.rejected.label).toBe("Từ chối");
    });

    it("ánh xạ đúng 4 giai đoạn cơ hội bán hàng B08", () => {
      expect(STAGE_LABELS.new).toBe("Mới");
      expect(STAGE_LABELS.qualified).toBe("Đã xác định");
      expect(STAGE_LABELS.proposal).toBe("Đề xuất");
      expect(STAGE_LABELS.won).toBe("Thắng");
    });

    it("tính toán giai đoạn tiếp theo (getNextStage) chuẩn B08", () => {
      expect(getNextStage("new")).toBe("qualified");
      expect(getNextStage("qualified")).toBe("proposal");
      expect(getNextStage("proposal")).toBe("won");
      expect(getNextStage("won")).toBeNull();
      expect(getNextStage("unknown")).toBeNull();
    });
  });

  describe("Định dạng ngày dd/mm/yyyy", () => {
    it("định dạng chuỗi ISO sang ngày dd/mm/yyyy", () => {
      const d = new Date(2026, 10, 20, 8, 30, 0); // 20/11/2026
      expect(formatDateVi(d.toISOString())).toBe("20/11/2026");
    });

    it("trả về '—' khi giá trị rỗng hoặc không hợp lệ", () => {
      expect(formatDateVi(null)).toBe("—");
      expect(formatDateVi(undefined)).toBe("—");
      expect(formatDateVi("")).toBe("—");
    });

    it("hỗ trợ tùy chọn kèm giờ phút dd/mm/yyyy HH:mm", () => {
      const d = new Date(2026, 10, 20, 8, 30, 0);
      const res = formatDateVi(d.toISOString(), true);
      expect(res).toContain("20/11/2026");
      expect(res).toContain(":");
    });
  });

  describe("Hiển thị người tạo (renderMembershipText)", () => {
    it("hiển thị 'Bạn' khi trùng với currentMembershipId", () => {
      expect(renderMembershipText("user-123", "user-123")).toBe("Bạn");
      expect(renderMembershipText("membership-dung", "membership-dung")).toBe("Bạn");
    });

    it("hiển thị tên người dùng chế độ mẫu", () => {
      expect(renderMembershipText("membership-dung")).toBe("Dũng");
      expect(renderMembershipText("membership-khoa")).toBe("Khoa");
      expect(renderMembershipText("membership-tuan")).toBe("Tuấn");
      expect(renderMembershipText("membership-yen")).toBe("Yến");
      expect(renderMembershipText("membership-bao")).toBe("Bảo");
    });

    it("hiển thị mã rút gọn TV-xxxx cho UUID hoặc mã kỹ thuật chế độ API", () => {
      const uuid = "11111111-1111-4111-8111-111111111111";
      expect(renderMembershipText(uuid, "other-user")).toBe("TV-1111");
      expect(renderMembershipText("membership-1a2b3c4d", "other-user")).toBe("TV-1a2b");
    });

    it("hiển thị tên người dùng bình thường khi là tên họ tiếng Việt", () => {
      expect(renderMembershipText("Nguyễn Văn Hùng", "other-user")).toBe("Nguyễn Văn Hùng");
    });

    it("trả về '—' khi không có thông tin người dùng", () => {
      expect(renderMembershipText(null)).toBe("—");
      expect(renderMembershipText(undefined)).toBe("—");
      expect(renderMembershipText("")).toBe("—");
    });
  });

  describe("Tóm tắt vật tư (getMaterialsSummary)", () => {
    it("trả về tên vật tư đơn lẻ khi chỉ có 1 dòng", () => {
      const row = {
        lines: [{ name: "Thép hình H150x150", quantity: 10 }],
      };
      expect(getMaterialsSummary(row)).toBe("Thép hình H150x150");
    });

    it("trả về tên vật tư đầu tiên kèm 'và N vật tư khác' khi có nhiều dòng", () => {
      const row = {
        lines: [
          { name: "Thép hình H150x150", quantity: 10 },
          { name: "Xi măng Holcim", quantity: 50 },
          { name: "Cát xây tô", quantity: 5 },
        ],
      };
      expect(getMaterialsSummary(row)).toBe("Thép hình H150x150 và 2 vật tư khác");
    });

    it("sử dụng materialsMap tra cứu tên khi dòng chỉ chứa materialId", () => {
      const row = {
        lines: [
          { materialId: "VT-001", quantity: 10 },
          { materialId: "VT-002", quantity: 50 },
        ],
      };
      const map = {
        "VT-001": "Thép hình H150x150",
        "VT-002": "Xi măng Holcim",
      };
      expect(getMaterialsSummary(row, map)).toBe("Thép hình H150x150 và 1 vật tư khác");
    });

    it("fallback về title hoặc name nếu không có lines", () => {
      expect(getMaterialsSummary({ title: "Yêu cầu mua gạch" })).toBe("Yêu cầu mua gạch");
      expect(getMaterialsSummary({})).toBe("—");
    });
  });
});
