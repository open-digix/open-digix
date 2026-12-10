/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

"use client";

import { useEffect } from "react";

export default function AppTitle({ name }: { name: string }) {
  useEffect(() => {
    if (name === "Ứng dụng") return;

    const title = `${name} · DigiX`;
    const keepAppTitle = () => {
      if (document.title !== title) document.title = title;
    };

    keepAppTitle();
    // Next may apply the static fallback metadata after this effect runs.
    const observer = new MutationObserver(keepAppTitle);
    observer.observe(document.head, {
      childList: true,
      characterData: true,
      subtree: true,
    });
    return () => observer.disconnect();
  }, [name]);

  return null;
}
