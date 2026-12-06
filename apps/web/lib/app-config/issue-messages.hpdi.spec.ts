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
