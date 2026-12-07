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
