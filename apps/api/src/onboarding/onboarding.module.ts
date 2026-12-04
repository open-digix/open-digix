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
import {
  KEYCLOAK_ADMIN_CONFIG,
  loadKeycloakAdminClientConfig,
} from '../auth/keycloak-admin.config';
import {
  KeycloakAdminClient,
  type KeycloakAdminClientConfig,
} from '../auth/keycloak-admin.client';
import { AuthModule } from '../auth/auth.module';
import { OIDC_CONFIG, type OidcConfig } from '../auth/auth.config';
import { TenantAdminRepository } from './tenant-admin.repository';
import { TenantAdminRegistrationController } from './tenant-admin-registration.controller';
import {
  KEYCLOAK_ADMIN_CLIENT,
  TENANT_ADMIN_IDENTITY_ISSUER,
  TENANT_ADMIN_REPOSITORY,
  TenantAdminRegistrationService,
} from './tenant-admin-registration.service';

@Module({
  imports: [AuthModule],
  controllers: [TenantAdminRegistrationController],
  providers: [
    {
      provide: KEYCLOAK_ADMIN_CONFIG,
      useFactory: loadKeycloakAdminClientConfig,
    },
    {
      provide: KEYCLOAK_ADMIN_CLIENT,
      inject: [KEYCLOAK_ADMIN_CONFIG],
      useFactory: (config: KeycloakAdminClientConfig) =>
        new KeycloakAdminClient(config),
    },
    TenantAdminRepository,
    {
      provide: TENANT_ADMIN_REPOSITORY,
      useExisting: TenantAdminRepository,
    },
    {
      provide: TENANT_ADMIN_IDENTITY_ISSUER,
      inject: [OIDC_CONFIG],
      useFactory: (config: OidcConfig) => config.issuer,
    },
    TenantAdminRegistrationService,
  ],
  exports: [TenantAdminRegistrationService],
})
export class OnboardingModule {}
