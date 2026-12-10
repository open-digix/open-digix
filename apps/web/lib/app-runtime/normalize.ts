/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import type {
  PublishedAppV25,
  NormalizedApp,
  NormalizedPage,
  NormalizedComponent,
} from "./types";

export function normalizeApp(app: PublishedAppV25): NormalizedApp {
  const normalizedPages: NormalizedPage[] = (app.pages || [])
    .map((page, pageIdx) => {
      const menuOrder = typeof page.menuOrder === "number" ? page.menuOrder : pageIdx;
      const hidden = Boolean(page.hidden);

      const normalizedComponents: NormalizedComponent[] = (page.components || [])
        .map((comp, compIdx) => {
          const componentVersion =
            typeof comp.componentVersion === "number" && comp.componentVersion >= 1
              ? comp.componentVersion
              : 1;
          const order = typeof comp.order === "number" ? comp.order : compIdx;
          const compHidden = Boolean(comp.hidden);

          return {
            ...comp,
            componentVersion,
            hidden: compHidden,
            order,
          };
        })
        .sort((a, b) => a.order - b.order);

      return {
        ...page,
        menuOrder,
        hidden,
        components: normalizedComponents,
      };
    })
    .sort((a, b) => a.menuOrder - b.menuOrder);

  return {
    ...app,
    pages: normalizedPages,
  };
}
