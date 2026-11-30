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
import { MockDataSource, encodeCursor, decodeCursor } from "./data-source";

describe("MockDataSource", () => {
  it("phân trang theo cursor (không trả tổng số bản ghi)", async () => {
    const ds = new MockDataSource();

    // Lấy trang 1 với limit = 2 (offset 0 -> 2, còn 4 items)
    const page1 = await ds.list("materials", { limit: 2 });
    expect(page1.items.length).toBe(2);
    expect(page1.nextCursor).toBeDefined();
    // Đảm bảo không có trường total hay page
    const page1Record = page1 as unknown as Record<string, unknown>;
    expect(page1Record.total).toBeUndefined();
    expect(page1Record.page).toBeUndefined();

    // Lấy trang 2 từ nextCursor (offset 2 -> 4, còn 2 items)
    const page2 = await ds.list("materials", { limit: 2, cursor: page1.nextCursor });
    expect(page2.items.length).toBe(2);
    expect(page2.items[0].id).not.toBe(page1.items[0].id);
    expect(page2.nextCursor).toBeDefined();

    // Lấy trang 3 từ nextCursor (offset 4 -> 6, hết items)
    const page3 = await ds.list("materials", { limit: 2, cursor: page2.nextCursor });
    expect(page3.items.length).toBe(2);
    // Sau trang 3 hết dữ liệu (tổng 6 items), nextCursor phải là undefined
    expect(page3.nextCursor).toBeUndefined();
  });

  it("mã hóa và giải mã cursor an toàn", () => {
    const encoded = encodeCursor(15);
    const decoded = decodeCursor(encoded);
    expect(decoded).toBe(15);

    expect(decodeCursor(undefined)).toBe(0);
    expect(decodeCursor("invalid-cursor")).toBe(0);
  });

  it("thêm bản ghi qua submit() và cập nhật danh sách", async () => {
    const ds = new MockDataSource();

    const submitRes = await ds.submit("requests", "create", {
      title: "Yêu cầu thử nghiệm",
      requester: "Tester",
    });

    expect(submitRes.success).toBe(true);
    expect(submitRes.id).toBeDefined();

    const list = await ds.list("requests", { limit: 10 });
    expect(list.items[0].id).toBe(submitRes.id);
    expect(list.items[0].title).toBe("Yêu cầu thử nghiệm");
  });

  it("thực hiện hành động qua runAction()", async () => {
    const ds = new MockDataSource();

    const actionRes = await ds.runAction("requests", "approve", { id: "PR-2026-001" });
    expect(actionRes.success).toBe(true);

    const record = await ds.get("requests", "PR-2026-001");
    expect(record?.status).toBe("approved");
  });

  describe("Bộ lọc trạng thái theo chuẩn B07", () => {
    it("dữ liệu mẫu chứa đầy đủ cả 4 trạng thái", async () => {
      const ds = new MockDataSource();
      const all = await ds.list("requests", { limit: 100 });
      const statuses = new Set(all.items.map((it) => it.status));
      expect(statuses.has("draft")).toBe(true);
      expect(statuses.has("submitted")).toBe(true);
      expect(statuses.has("approved")).toBe(true);
      expect(statuses.has("rejected")).toBe(true);
    });

    it("lọc chính xác theo từng trạng thái tab", async () => {
      const ds = new MockDataSource();

      const drafts = await ds.list("requests", { status: "draft" });
      expect(drafts.items.length).toBeGreaterThan(0);
      expect(drafts.items.every((it) => it.status === "draft")).toBe(true);

      const submitted = await ds.list("requests", { status: "submitted" });
      expect(submitted.items.length).toBeGreaterThan(0);
      expect(submitted.items.every((it) => it.status === "submitted")).toBe(true);

      const approved = await ds.list("requests", { status: "approved" });
      expect(approved.items.length).toBeGreaterThan(0);
      expect(approved.items.every((it) => it.status === "approved")).toBe(true);

      const rejected = await ds.list("requests", { status: "rejected" });
      expect(rejected.items.length).toBeGreaterThan(0);
      expect(rejected.items.every((it) => it.status === "rejected")).toBe(true);
    });
  });

  describe("Cô lập người liên hệ theo khách hàng (parentId)", () => {
    it("chỉ trả về người liên hệ thuộc đúng khách hàng", async () => {
      const ds = new MockDataSource();

      // KH-001 (Hòa Phát) chỉ có liên hệ của Hòa Phát
      const hpContacts = await ds.list("contacts", { parentId: "KH-001" });
      expect(hpContacts.items.length).toBe(2);
      expect(hpContacts.items.every((ct) => ct.customerId === "KH-001")).toBe(true);

      // KH-002 (Nam Long) chỉ có liên hệ của Nam Long
      const nlContacts = await ds.list("contacts", { parentId: "KH-002" });
      expect(nlContacts.items.length).toBe(1);
      expect(nlContacts.items[0].customerId).toBe("KH-002");
      expect(nlContacts.items[0].name).toBe("Lê Thị Bích");

      // Cột created_at / createdAt có giá trị hợp lệ
      expect(nlContacts.items[0].created_at).toBeDefined();
    });

    it("tạo mới người liên hệ tự động gắn đúng customerId", async () => {
      const ds = new MockDataSource();

      const res = await ds.submit(
        "contacts",
        "create",
        {
          name: "Nguyễn Văn Mới",
          email: "moi@hoaphat.example.com",
        },
        { parentId: "KH-001" }
      );

      expect(res.success).toBe(true);
      expect(res.data?.customerId).toBe("KH-001");
      expect(res.data?.created_at).toBeDefined();

      // Kiểm tra danh sách sau khi tạo
      const hpContacts = await ds.list("contacts", { parentId: "KH-001" });
      expect(hpContacts.items[0].name).toBe("Nguyễn Văn Mới");
      expect(hpContacts.items[0].customerId).toBe("KH-001");

      // Không lẫn sang KH-002
      const nlContacts = await ds.list("contacts", { parentId: "KH-002" });
      expect(nlContacts.items.some((ct) => ct.name === "Nguyễn Văn Mới")).toBe(false);
    });
  });

  describe("Chuyển giai đoạn cơ hội theo chuẩn B08", () => {
    it("chuyển giai đoạn thêm dòng lịch sử và tăng phiên bản", async () => {
      const ds = new MockDataSource();

      // OPP-001 đang ở new, lockVersion 1
      const initial = await ds.get("opportunities", "OPP-001");
      expect(initial?.stage).toBe("new");
      expect(initial?.lockVersion).toBe(1);

      const res1 = await ds.runAction("opportunities", "advance", { id: "OPP-001" });
      expect(res1.success).toBe(true);

      const updated1 = await ds.get("opportunities", "OPP-001");
      expect(updated1?.stage).toBe("qualified");
      expect(updated1?.lockVersion).toBe(2);
      expect(Array.isArray(updated1?.history)).toBe(true);
      const hist1 = updated1?.history as Record<string, unknown>[];
      expect(hist1.length).toBe(1);
      expect(hist1[0].from_stage).toBe("new");
      expect(hist1[0].to_stage).toBe("qualified");
      expect(hist1[0].opportunity_lock_version).toBe(1);
      expect(hist1[0].created_at).toBeDefined();

      // Chuyển tiếp sang proposal
      const res2 = await ds.runAction("opportunities", "advance", { id: "OPP-001" });
      expect(res2.success).toBe(true);
      const updated2 = await ds.get("opportunities", "OPP-001");
      expect(updated2?.stage).toBe("proposal");
      expect(updated2?.lockVersion).toBe(3);
      expect((updated2?.history as Record<string, unknown>[]).length).toBe(2);

      // Chuyển tiếp sang won
      const res3 = await ds.runAction("opportunities", "advance", { id: "OPP-001" });
      expect(res3.success).toBe(true);
      const updated3 = await ds.get("opportunities", "OPP-001");
      expect(updated3?.stage).toBe("won");
      expect(updated3?.lockVersion).toBe(4);
    });

    it("ở giai đoạn 'won' (Thắng) không cho chuyển tiếp", async () => {
      const ds = new MockDataSource();

      // OPP-004 đã ở won
      const oppWon = await ds.get("opportunities", "OPP-004");
      expect(oppWon?.stage).toBe("won");

      const res = await ds.runAction("opportunities", "advance", { id: "OPP-004" });
      expect(res.success).toBe(false);
      expect(res.message).toContain("giai đoạn cuối");

      // Phiên bản và giai đoạn giữ nguyên
      const after = await ds.get("opportunities", "OPP-004");
      expect(after?.stage).toBe("won");
      expect(after?.lockVersion).toBe(oppWon?.lockVersion);
    });
  });
});
