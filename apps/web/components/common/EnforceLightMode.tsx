/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

"use client";

import { useEffect } from "react";

export default function EnforceLightMode() {
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", "light");
  }, []);

  return null;
}
