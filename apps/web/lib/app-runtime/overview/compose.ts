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

import type { PublishedAppV25 } from "../types";
import {
  CONTEXT_OPTIONS_REGISTRY,
  CRM_METRICS_REGISTRY,
  ERP_METRICS_REGISTRY,
  OVERVIEW_DOMAIN_LABELS,
  OVERVIEW_DOMAIN_ORDER,
  OVERVIEW_REGISTRY,
  type OverviewCardSpec,
  type OverviewContextOption,
  type OverviewDomain,
  type OverviewMetricSpec,
  type OverviewZone,
} from "./registry";

export interface ComposeOverviewOptions {
  readonly attendanceEnabled?: boolean;
  readonly aiEnabled?: boolean;
}

export interface ComposedOverview {
  readonly zones: Record<OverviewZone, OverviewCardSpec[]>;
  readonly hasAnyCard: boolean;
}

export const OVERVIEW_PAGE_ID = "tong-quan";

function hasAnyPermission(
  userPermissions: ReadonlySet<string>,
  required: readonly string[],
): boolean {
  return required.some((perm) => userPermissions.has(perm));
}

function activeFeatureIds(
  app: Pick<PublishedAppV25, "features">,
  attendanceEnabled: boolean,
): Set<string> {
  const ids = new Set<string>();
  for (const feat of app.features || []) {
    if (!feat?.id) continue;
    if (feat.id === "hr.attendance" && !attendanceEnabled) continue;
    ids.add(feat.id);
  }
  return ids;
}

function buildMetricGroupCard(
  domain: "erp" | "crm",
  registry: readonly OverviewMetricSpec[],
  featureIds: ReadonlySet<string>,
  permSet: ReadonlySet<string>,
): OverviewCardSpec | null {
  const visibleMetrics = registry.filter(
    (m) => featureIds.has(m.featureId) && permSet.has(m.permission),
  );
  if (visibleMetrics.length === 0) return null;
  const primary = visibleMetrics[0];
  return {
    id: `${domain}_metric_group`,
    domain,
    zone: "D",
    kind: "metric_group",
    title: OVERVIEW_DOMAIN_LABELS[domain],
    featureId: primary.featureId,
    resource: primary.resource,
    metrics: visibleMetrics,
  };
}

function sortByDomainOrder(cards: OverviewCardSpec[]): OverviewCardSpec[] {
  const orderIndex = (domain: OverviewDomain) =>
    OVERVIEW_DOMAIN_ORDER.indexOf(domain);
  return [...cards].sort((a, b) => orderIndex(a.domain) - orderIndex(b.domain));
}

/**
 * Dựng danh sách thẻ Tổng quan theo bố cục HPDI, gom tối đa 1 thẻ mỗi phân hệ
 * trong từng vùng và sắp xếp đúng thứ tự MUA HÀNG & KHO → BÁN HÀNG → NHÂN SỰ → CHUNG.
 */
export function composeOverview(
  app: Pick<PublishedAppV25, "features">,
  permissions: readonly string[],
  options: ComposeOverviewOptions = {},
): ComposedOverview {
  const attendanceEnabled = options.attendanceEnabled !== false;
  const featureIds = activeFeatureIds(app, attendanceEnabled);
  const permSet = new Set(permissions);

  const zones: Record<OverviewZone, OverviewCardSpec[]> = {
    H: [],
    P: [],
    D: [],
    I: [],
  };

  const seenDomainPerZone = new Set<string>();
  const pushCard = (card: OverviewCardSpec) => {
    const key = `${card.zone}:${card.domain}`;
    if (seenDomainPerZone.has(key)) return;
    seenDomainPerZone.add(key);
    zones[card.zone].push(card);
  };

  for (const entry of OVERVIEW_REGISTRY) {
    if (!entry.requiredFeatures.some((fid) => featureIds.has(fid))) continue;
    if (!hasAnyPermission(permSet, entry.requiredPermissions)) continue;
    pushCard({
      id: entry.id,
      domain: entry.domain,
      zone: entry.zone,
      kind: entry.kind,
      title: entry.title,
      featureId: entry.featureId,
      resource: entry.resource,
    });
  }

  const erpMetrics = buildMetricGroupCard(
    "erp",
    ERP_METRICS_REGISTRY,
    featureIds,
    permSet,
  );
  if (erpMetrics) pushCard(erpMetrics);

  const crmMetrics = buildMetricGroupCard(
    "crm",
    CRM_METRICS_REGISTRY,
    featureIds,
    permSet,
  );
  if (crmMetrics) pushCard(crmMetrics);

  const contextOptions: OverviewContextOption[] = [];
  for (const domainEntry of CONTEXT_OPTIONS_REGISTRY) {
    const match = domainEntry.candidates.find(
      (c) => featureIds.has(c.featureId) && permSet.has(c.permission),
    );
    if (match) {
      contextOptions.push({
        id: domainEntry.domain,
        label: domainEntry.label,
        featureId: match.featureId,
        resource: match.resource,
      });
    }
  }

  if (contextOptions.length > 0) {
    const first = contextOptions[0];
    zones.I.push({
      id: "overview_context_assistant",
      domain: first.id,
      zone: "I",
      kind: "context_assistant",
      title: "Trợ lý ngữ cảnh",
      featureId: first.featureId,
      resource: first.resource,
      contexts: contextOptions,
    });
  }

  zones.H = sortByDomainOrder(zones.H);
  zones.P = sortByDomainOrder(zones.P);
  zones.D = sortByDomainOrder(zones.D);
  zones.I = sortByDomainOrder(zones.I);

  const hasAnyCard =
    zones.H.length > 0 ||
    zones.P.length > 0 ||
    zones.D.length > 0 ||
    zones.I.length > 0;

  return { zones, hasAnyCard };
}

export function isOverviewPage(
  page: Pick<PublishedAppV25["pages"][number], "id" | "path" | "layout">,
): boolean {
  if (page.layout === "hpdi_overview") return true;
  const normId = (page.id || "").trim().toLowerCase();
  const normPath = (page.path || "").trim().replace(/^\/+|\/+$/g, "").toLowerCase();
  return (
    normId === "tong-quan" ||
    normId === "overview" ||
    normPath === "tong-quan" ||
    normPath === "overview"
  );
}

/**
 * Đảm bảo mọi app (kể cả app cũ đã xuất bản trước đây) luôn có đúng một trang
 * "Tổng quan" (layout `hpdi_overview`) ở vị trí đầu tiên của danh sách trang.
 */
export function ensureOverviewPage(app: PublishedAppV25): PublishedAppV25 {
  const existingOverview = app.pages.find((p) => isOverviewPage(p));
  const otherPages = app.pages.filter((p) => !isOverviewPage(p));
  const overviewPage: PublishedAppV25["pages"][number] = existingOverview
    ? {
        ...existingOverview,
        id: existingOverview.id || OVERVIEW_PAGE_ID,
        label: "Tổng quan",
        path: existingOverview.path || OVERVIEW_PAGE_ID,
        layout: "hpdi_overview",
        menuOrder: 0,
        hidden: false,
      }
    : {
        id: OVERVIEW_PAGE_ID,
        label: "Tổng quan",
        path: OVERVIEW_PAGE_ID,
        layout: "hpdi_overview",
        menuOrder: 0,
        visibleToRoles: (app.roles || []).map((r) => r.id),
        hidden: false,
        components: [],
      };

  return {
    ...app,
    pages: [overviewPage, ...otherPages],
  };
}
