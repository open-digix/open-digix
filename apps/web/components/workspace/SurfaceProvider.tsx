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
