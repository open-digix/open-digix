/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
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
