/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

// NGUỒN GỐC: Chép từ docs/examples/*-v2.5.json, phục vụ MẪU THỬ (PREVIEW) và runtime độc lập.
import erpAJson from "./fixtures/erp-a-app-v2.5.json";
import crmAJson from "./fixtures/crm-a-app-v2.5.json";
import crmBJson from "./fixtures/crm-b-app-v2.5.json";
import hybridJson from "./fixtures/hybrid-app-v2.5.json";
import type { PublishedAppV25 } from "./types";

export const FIXTURE_ERP_A = erpAJson as unknown as PublishedAppV25;
export const FIXTURE_CRM_A = crmAJson as unknown as PublishedAppV25;
export const FIXTURE_CRM_B = crmBJson as unknown as PublishedAppV25;
export const FIXTURE_HYBRID = hybridJson as unknown as PublishedAppV25;

export interface FixtureMeta {
  id: string;
  name: string;
  filename: string;
  app: PublishedAppV25;
}

export const FIXTURE_METAS: FixtureMeta[] = [
  {
    id: "erp-a",
    name: "ERP A - Vật tư và mua hàng",
    filename: "erp-a-app-v2.5.json",
    app: FIXTURE_ERP_A,
  },
  {
    id: "crm-a",
    name: "CRM A - Khách hàng đội kinh doanh",
    filename: "crm-a-app-v2.5.json",
    app: FIXTURE_CRM_A,
  },
  {
    id: "crm-b",
    name: "CRM B - Khách hàng và cơ hội",
    filename: "crm-b-app-v2.5.json",
    app: FIXTURE_CRM_B,
  },
  {
    id: "hybrid",
    name: "Hybrid - Khách hàng và vật tư",
    filename: "hybrid-app-v2.5.json",
    app: FIXTURE_HYBRID,
  },
];

export function getRuntimeSync(appId: string): PublishedAppV25 | null {
  if (
    appId === "11111111-1111-4111-8111-111111111111" ||
    appId === "erp-a" ||
    appId === "erp"
  ) {
    return FIXTURE_ERP_A;
  }
  if (
    appId === "22222222-2222-4222-8222-222222222222" ||
    appId === "crm-a" ||
    appId === "crm"
  ) {
    return FIXTURE_CRM_A;
  }
  if (appId === "33333333-3333-4333-8333-333333333333" || appId === "crm-b") {
    return FIXTURE_CRM_B;
  }
  if (appId === "44444444-4444-4444-8444-444444444444" || appId === "hybrid") {
    return FIXTURE_HYBRID;
  }
  return null;
}
