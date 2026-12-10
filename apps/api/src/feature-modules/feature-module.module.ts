/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { Module } from '@nestjs/common';
import { FeatureModuleRegistry } from './feature-module.registry';

@Module({
  providers: [FeatureModuleRegistry],
  exports: [FeatureModuleRegistry],
})
export class FeatureModuleModule {}
