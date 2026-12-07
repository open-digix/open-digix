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

import type { AiAppOption } from "./types";

/**
 * Returns prompts only when the selected application is recognisably HR.
 * Unknown applications intentionally receive no prompts instead of generic
 * examples from another business domain.
 */
export function getAssistantPromptSuggestions(app: AiAppOption | undefined): readonly string[] {
  if (!app) return [];

  const identity = `${app.key ?? ""} ${app.name}`
    .toLocaleLowerCase("vi-VN")
    .replace(/[_-]+/g, " ");
  const isHrApp =
    /(^|[^a-z])(hr|employee|employees|nhan\s*su|nhân\s*sự|nhan\s*vien|nhân\s*viên)([^a-z]|$)/i.test(identity);

  if (!isHrApp) return [];

  return [
    "Nhân viên nào chưa liên kết tài khoản?",
    "Danh sách nhân viên đang hoạt động gồm những ai?",
    "Những nhân viên nào đang có người duyệt?",
  ];
}
