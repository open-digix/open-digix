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
import { AppAuthorizationRepository } from './app-authorization.repository';
import { APP_AUTHORIZATION_REPOSITORY } from './app-authorization.types';
import { AppAuthorizationService } from './app-authorization.service';
import { ApplicationAclBootstrapService } from './application-acl-bootstrap.service';
import { AppRoleController } from './app-role.controller';
import { AppRoleManagementRepository } from './app-role-management.repository';
import { AppRoleManagementService } from './app-role-management.service';
import { IdentityContextRepository } from './identity-context.repository';
import { IdentityContextService } from './identity-context.service';
import { MeController } from './me.controller';

@Module({
  controllers: [MeController, AppRoleController],
  providers: [
    IdentityContextRepository,
    IdentityContextService,
    AppAuthorizationRepository,
    {
      provide: APP_AUTHORIZATION_REPOSITORY,
      useExisting: AppAuthorizationRepository,
    },
    AppAuthorizationService,
    ApplicationAclBootstrapService,
    AppRoleManagementRepository,
    AppRoleManagementService,
  ],
  exports: [
    IdentityContextService,
    AppAuthorizationService,
    ApplicationAclBootstrapService,
    AppRoleManagementService,
  ],
})
export class IdentityModule {}
