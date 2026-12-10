/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

export const CATALOG_VERSION = '2026-11-demo-1' as const;
export const CATALOG_SCHEMA_VERSION = 1 as const;

export type CatalogSchemaVersion = typeof CATALOG_SCHEMA_VERSION;
export type CatalogFeatureStatus = 'supported' | 'deprecated';
export type CatalogDomain = 'erp' | 'crm' | 'hr';
export type CatalogComponent =
  | 'form'
  | 'table'
  | 'detail'
  | 'metric'
  | 'action'
  | 'my_tasks'
  | 'process_guard'
  | 'context_assistant';

export interface CatalogAction {
  readonly resource: string;
  readonly action: string;
  readonly permission: string;
}

export interface CatalogFeature {
  readonly id: string;
  readonly version: CatalogSchemaVersion;
  readonly domain: CatalogDomain;
  readonly resources: readonly string[];
  readonly actions: readonly CatalogAction[];
  readonly permissions: readonly string[];
  readonly dependencies: readonly string[];
  readonly components: readonly CatalogComponent[];
  readonly status: CatalogFeatureStatus;
}

export interface CatalogPreset {
  readonly id: 'erp' | 'crm' | 'hr' | 'blank';
  readonly version: CatalogSchemaVersion;
  readonly suggestedFeatures: readonly string[];
}

export interface CatalogFeaturesResponse {
  readonly catalogVersion: typeof CATALOG_VERSION;
  readonly features: readonly CatalogFeature[];
}

export interface CatalogPresetsResponse {
  readonly catalogVersion: typeof CATALOG_VERSION;
  readonly presets: readonly CatalogPreset[];
}
