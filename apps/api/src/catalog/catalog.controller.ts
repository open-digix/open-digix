/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { Controller, Get } from '@nestjs/common';
import { TenantScoped } from '../identity/tenant-context.decorator';
import type {
  CatalogFeaturesResponse,
  CatalogPresetsResponse,
} from './catalog.types';
import { CatalogService } from './catalog.service';

@TenantScoped()
@Controller('v1/catalog')
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get('features')
  getFeatures(): CatalogFeaturesResponse {
    return this.catalog.getFeatures();
  }

  @Get('presets')
  getPresets(): CatalogPresetsResponse {
    return this.catalog.getPresets();
  }
}
