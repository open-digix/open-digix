/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { MaterialsModule } from '../materials/materials.module';
import { AppShareAccessController } from './app-share-access.controller';
import { AppShareIncomingController } from './app-share-incoming.controller';
import { AppShareAccessService } from './app-share-access.service';
import { AppShareController } from './app-share.controller';
import { AppShareRepository } from './app-share.repository';
import { AppShareService } from './app-share.service';

@Module({
  imports: [IdentityModule, MaterialsModule],
  controllers: [
    AppShareController,
    AppShareAccessController,
    AppShareIncomingController,
  ],
  providers: [AppShareRepository, AppShareService, AppShareAccessService],
  exports: [AppShareRepository],
})
export class AppShareModule {}
