/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

"use client";

import React, { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

export default function WorkspacePageTransition({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    // Tránh chạy hiệu ứng ở lần tải trang đầu tiên (ngăn nháy layout)
    const handle = requestAnimationFrame(() => {
      setMounted(true);
    });
    return () => cancelAnimationFrame(handle);
  }, []);

  return (
    <div
      key={pathname}
      className={`ws-page-transition ${mounted ? "ws-page-animate" : ""}`}
    >
      {children}
    </div>
  );
}
