/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

/** This form is explicitly in Vietnam time, never the browser's local zone. */
export function attendanceDateInput(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) {
    throw new Error("Ngày giờ Việt Nam chưa hợp lệ.");
  }
  const date = new Date(`${value}:00+07:00`);
  if (!Number.isFinite(date.getTime())) {
    throw new Error("Ngày giờ Việt Nam chưa hợp lệ.");
  }
  return date.toISOString();
}
