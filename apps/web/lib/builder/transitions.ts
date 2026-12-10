/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import type { BuilderTransitionDefinition } from "./types";

const OP_MAP: Record<string, string> = {
  eq: "=",
  lt: "<",
  gte: "≥",
};

export function formatTransitionToVietnamese(
  trans: BuilderTransitionDefinition,
): string {
  if (!trans.when?.all || trans.when.all.length === 0) {
    return `Từ "${trans.from}" sang "${trans.to}" (luôn chuyển tiếp)`;
  }

  const conditions = trans.when.all.map((c) => {
    const op = OP_MAP[c.op] || c.op;
    let formattedVal = String(c.value);
    if (typeof c.value === "number") {
      formattedVal = c.value.toLocaleString("vi-VN");
    }
    return `${c.field} ${op} ${formattedVal}`;
  });

  return `Từ ${trans.from} sang ${trans.to} khi ${conditions.join(" và ")}`;
}
