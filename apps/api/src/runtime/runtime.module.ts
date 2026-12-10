/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { IdentityModule } from '../identity/identity.module';
import {
  RuntimeApplicationsController,
  RuntimeController,
} from './runtime.controller';
import { RuntimeRepository } from './runtime.repository';
import { RuntimeDashboardRepository } from './runtime-dashboard.repository';
import { RuntimeService } from './runtime.service';

@Module({
  imports: [CatalogModule, IdentityModule],
  controllers: [RuntimeController, RuntimeApplicationsController],
  providers: [RuntimeRepository, RuntimeDashboardRepository, RuntimeService],
})
export class RuntimeModule {}
