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
  readonly zone: 'main' | 'side';
  readonly label?: string;
  readonly order?: number;
  readonly visibleToRoles?: readonly string[];
  readonly hidden?: boolean;
}

export interface RuntimePage {
  readonly id: string;
  readonly label: string;
  readonly path: string;
  readonly layout: 'single' | 'two_columns';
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
