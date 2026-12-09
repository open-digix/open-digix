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
  readonly appKey?: string;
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
