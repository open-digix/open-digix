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
