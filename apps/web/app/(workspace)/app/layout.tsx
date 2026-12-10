/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Ứng dụng · DigiX",
};

export default function AppRoutesLayout({ children }: { children: React.ReactNode }) {
  return children;
}
