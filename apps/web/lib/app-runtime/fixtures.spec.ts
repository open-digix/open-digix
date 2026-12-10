/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import { FIXTURE_METAS } from "./fixtures";

describe("fixtures sync check", () => {
  it("so khớp nội dung fixture trong apps/web với docs/examples/", () => {
    // Đường dẫn tới docs/examples từ apps/web/lib/app-runtime
    const docsExamplesDir = path.resolve(process.cwd(), "../../docs/examples");

    // Nếu test chạy ở context apps/web
    const exists = fs.existsSync(docsExamplesDir);
    if (!exists) {
      // Khi chạy trong standalone container hoặc context độc lập, bỏ qua nếu thư mục docs không tồn tại
      return;
    }

    for (const meta of FIXTURE_METAS) {
      const docPath = path.join(docsExamplesDir, meta.filename);
      expect(fs.existsSync(docPath), `File docs/examples/${meta.filename} phai ton tai`).toBe(true);

      const docContent = JSON.parse(fs.readFileSync(docPath, "utf-8"));
      expect(meta.app).toEqual(docContent);
    }
  });
});
