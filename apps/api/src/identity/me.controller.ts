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

import {
  Controller,
  Get,
  Headers,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { IdentityContextService } from './identity-context.service';
import type { MeResponse } from './identity.types';

@Controller('v1/me')
export class MeController {
  constructor(private readonly identityContext: IdentityContextService) {}

  @Get()
  getMe(
    @Req() request: AuthenticatedRequest,
    @Headers('x-tenant-id') tenantId?: string,
  ): Promise<MeResponse> {
    const identity = request.authenticatedIdentity;
    if (!identity) {
      throw new UnauthorizedException({
        error: {
          code: 'AUTHENTICATION_REQUIRED',
          message: 'A Bearer access token is required.',
        },
      });
    }

    return this.identityContext.getMe(identity, tenantId);
  }
}
