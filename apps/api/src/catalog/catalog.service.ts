/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { Injectable } from '@nestjs/common';
import { CATALOG_FEATURES, CATALOG_PRESETS } from './catalog.registry';
import {
  CATALOG_VERSION,
  type CatalogFeature,
  type CatalogFeaturesResponse,
  type CatalogPreset,
  type CatalogPresetsResponse,
} from './catalog.types';

function copyFeature(value: CatalogFeature): CatalogFeature {
  return {
    ...value,
    resources: [...value.resources],
    actions: [...value.actions],
    permissions: [...value.permissions],
    dependencies: [...value.dependencies],
    components: [...value.components],
  };
}

function copyPreset(value: CatalogPreset): CatalogPreset {
  return {
    ...value,
    suggestedFeatures: [...value.suggestedFeatures],
  };
}

@Injectable()
export class CatalogService {
  getFeatures(): CatalogFeaturesResponse {
    return {
      catalogVersion: CATALOG_VERSION,
      features: CATALOG_FEATURES.map(copyFeature),
    };
  }

  getFeature(featureId: string): CatalogFeature | undefined {
    const feature = CATALOG_FEATURES.find((item) => item.id === featureId);
    return feature ? copyFeature(feature) : undefined;
  }

  getPresets(): CatalogPresetsResponse {
    return {
      catalogVersion: CATALOG_VERSION,
      presets: CATALOG_PRESETS.map(copyPreset),
    };
  }

  getPreset(presetId: CatalogPreset['id']): CatalogPreset | undefined {
    const preset = CATALOG_PRESETS.find((item) => item.id === presetId);
    return preset ? copyPreset(preset) : undefined;
  }
}
