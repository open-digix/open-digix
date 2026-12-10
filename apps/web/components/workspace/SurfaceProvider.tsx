/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

"use client";

import { createContext, useContext } from "react";
import type { SurfaceConfig } from "../../lib/surface";

const DEFAULT_SURFACE_CONFIG: SurfaceConfig = {
  surface: "all",
  controlUrl: "",
  appUrl: "",
};

const SurfaceContext = createContext<SurfaceConfig>(DEFAULT_SURFACE_CONFIG);

export function SurfaceProvider({
  config,
  children,
}: {
  config: SurfaceConfig;
  children: React.ReactNode;
}) {
  return (
    <SurfaceContext.Provider value={config}>{children}</SurfaceContext.Provider>
  );
}

export function useSurface(): SurfaceConfig {
  return useContext(SurfaceContext);
}
