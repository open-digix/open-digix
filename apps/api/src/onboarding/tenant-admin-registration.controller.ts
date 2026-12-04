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

import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { Public } from '../auth/public.decorator';
import { parseTenantAdminRegistrationBody } from './tenant-admin-registration.input';
import { TenantAdminRegistrationService } from './tenant-admin-registration.service';

export interface TenantAdminRegistrationResponse {
  readonly tenantId: string;
  readonly tenantSlug: string;
  readonly username: string;
}

@Controller('v1/public')
export class TenantAdminRegistrationController {
  constructor(private readonly registration: TenantAdminRegistrationService) {}

  @Post('tenant-registrations')
  @Public()
  @HttpCode(HttpStatus.CREATED)
  async register(
    @Body() body: unknown,
  ): Promise<TenantAdminRegistrationResponse> {
    const input = parseTenantAdminRegistrationBody(body);
    const created = await this.registration.register(input);

    return {
      tenantId: created.tenantId,
      tenantSlug: created.tenantSlug,
      username: created.username,
    };
  }
}
