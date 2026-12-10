/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { OIDC_CONFIG, type OidcConfig } from '../auth/auth.config';
import {
  KeycloakAdminClient,
  type KeycloakAdminClientConfig,
} from '../auth/keycloak-admin.client';
import {
  KEYCLOAK_ADMIN_CONFIG,
  loadKeycloakAdminClientConfig,
} from '../auth/keycloak-admin.config';
import { TenantMemberController } from './tenant-member.controller';
import { TenantMemberRepository } from './tenant-member.repository';
import {
  TENANT_MEMBER_IDENTITY_ISSUER,
  TENANT_MEMBER_KEYCLOAK,
  TENANT_MEMBER_REPOSITORY,
  TenantMemberService,
} from './tenant-member.service';

@Module({
  imports: [AuthModule],
  controllers: [TenantMemberController],
  providers: [
    {
      provide: KEYCLOAK_ADMIN_CONFIG,
      useFactory: loadKeycloakAdminClientConfig,
    },
    {
      provide: TENANT_MEMBER_KEYCLOAK,
      inject: [KEYCLOAK_ADMIN_CONFIG],
      useFactory: (config: KeycloakAdminClientConfig) =>
        new KeycloakAdminClient(config),
    },
    TenantMemberRepository,
    { provide: TENANT_MEMBER_REPOSITORY, useExisting: TenantMemberRepository },
    {
      provide: TENANT_MEMBER_IDENTITY_ISSUER,
      inject: [OIDC_CONFIG],
      useFactory: (config: OidcConfig) => config.issuer,
    },
    TenantMemberService,
  ],
  exports: [TenantMemberService],
})
export class TenantMemberModule {}
