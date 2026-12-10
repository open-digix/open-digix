/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";
import { getAssistantPromptSuggestions } from "./prompt-suggestions";

describe("getAssistantPromptSuggestions", () => {
  it("trả gợi ý đúng ngữ cảnh cho ứng dụng nhân sự", () => {
    const prompts = getAssistantPromptSuggestions({
      id: "hr-app",
      key: "quan_ly_nhan_su",
      name: "Quản lý nhân viên",
    });

    expect(prompts).toContain("Nhân viên nào chưa liên kết tài khoản?");
    expect(prompts).not.toContain("Nhập kho khi nào?");
  });

  it("không hiển thị gợi ý nghiệp vụ khác cho ứng dụng không nhận diện được", () => {
    expect(
      getAssistantPromptSuggestions({
        id: "custom-app",
        key: "custom_workflow",
        name: "Ứng dụng nội bộ",
      }),
    ).toEqual([]);
  });

  it("không trả gợi ý khi chưa có ứng dụng", () => {
    expect(getAssistantPromptSuggestions(undefined)).toEqual([]);
  });
});
