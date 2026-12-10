/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { expect, it } from "vitest";
import { CATALOG_FIXTURE_FEATURES } from "./__fixtures__/catalog";
import { buildDefaultAppLayout } from "./default-layout";
import { sanitizeDraftDefinitionV25 } from "./issue-messages";

it("keeps the HPDI overview layout and zones when sending a draft to the API", () => {
  const defaults = buildDefaultAppLayout(
    CATALOG_FIXTURE_FEATURES.filter((feature) =>
      ["erp.materials", "erp.purchase_requests"].includes(feature.id),
    ),
  );
  const sanitized = sanitizeDraftDefinitionV25({
    schemaVersion: "2.5",
    tenantId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    appId: "11111111-1111-4111-8111-111111111111",
    version: 1,
    name: "ERP",
    features: [
      { id: "erp.materials", version: 1 },
      { id: "erp.purchase_requests", version: 1 },
    ],
    ...defaults,
  });
  expect(sanitized.pages[0].layout).toBe("hpdi_overview");
  expect(sanitized.pages[0].components.map((component) => component.zone)).toEqual([
    "H", "P", "D", "I",
  ]);
});
