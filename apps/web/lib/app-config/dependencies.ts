/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import type { CatalogFeature, FeatureId } from "./types";

/**
 * Calculates missing dependencies for a list of selected features against the catalog.
 * Returns an array of feature IDs that are required by the selected features but not yet selected.
 */
export function getMissingDependencies(
  selectedFeatureIds: readonly FeatureId[],
  catalogFeatures: readonly CatalogFeature[],
): FeatureId[] {
  const selectedSet = new Set(selectedFeatureIds);
  const missing = new Set<FeatureId>();

  const featureMap = new Map<FeatureId, CatalogFeature>(
    catalogFeatures.map((f) => [f.id, f]),
  );

  for (const id of selectedFeatureIds) {
    const feat = featureMap.get(id);
    if (!feat || !feat.dependencies) continue;

    for (const depId of feat.dependencies) {
      if (!selectedSet.has(depId)) {
        missing.add(depId);
      }
    }
  }

  return Array.from(missing);
}

/**
 * Calculates which currently selected features would be broken/affected
 * if `featureToRemove` is deselected.
 * Returns an array of dependent feature IDs.
 */
export function getAffectedDependents(
  featureToRemove: FeatureId,
  selectedFeatureIds: readonly FeatureId[],
  catalogFeatures: readonly CatalogFeature[],
): FeatureId[] {
  const featureMap = new Map<FeatureId, CatalogFeature>(
    catalogFeatures.map((f) => [f.id, f]),
  );

  const affected: FeatureId[] = [];

  for (const id of selectedFeatureIds) {
    if (id === featureToRemove) continue;
    const feat = featureMap.get(id);
    if (!feat || !feat.dependencies) continue;

    if (feat.dependencies.includes(featureToRemove)) {
      affected.push(id);
    }
  }

  return affected;
}
