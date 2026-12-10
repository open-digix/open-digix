/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

export interface RuntimeFeature {
  readonly id: string;
  readonly version: number;
}

export interface RuntimeComponent {
  readonly id: string;
  readonly type: string;
  readonly componentVersion?: number;
  readonly featureId: string;
  readonly resource: string;
  readonly action?: string;
  readonly zone: 'main' | 'side' | 'H' | 'P' | 'D' | 'I';
  readonly label?: string;
  readonly order?: number;
  readonly visibleToRoles?: readonly string[];
  readonly hidden?: boolean;
}

export interface RuntimePage {
  readonly id: string;
  readonly label: string;
  readonly path: string;
  readonly layout: 'single' | 'two_columns' | 'hpdi_overview';
  readonly menuOrder?: number;
  readonly visibleToRoles?: readonly string[];
  readonly hidden?: boolean;
  readonly components: readonly RuntimeComponent[];
}

export interface PublishedRuntimeSnapshot {
  readonly appId: string;
  readonly version: number;
  readonly schemaVersion: string;
  readonly name: string;
  readonly pinnedCatalogVersion: string | null;
  readonly snapshotChecksum: string;
  readonly effectiveRoleCodes: readonly string[];
  readonly effectivePermissions: readonly string[];
  readonly features: readonly RuntimeFeature[];
  readonly pages: readonly RuntimePage[];
}

export interface RuntimeApplicationSummary {
  readonly appId: string;
  readonly version: number;
  readonly schemaVersion: string;
  readonly name: string;
  readonly pinnedCatalogVersion: string | null;
  readonly snapshotChecksum: string;
}

export interface RuntimeMetric {
  readonly id: string;
  readonly featureId: string;
  readonly resource: string;
  readonly value: number;
}

export interface RuntimeDashboardSummary {
  readonly appId: string;
  readonly version: number;
  readonly metrics: readonly RuntimeMetric[];
}
