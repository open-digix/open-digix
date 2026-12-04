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
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
  SetMetadata,
} from '@nestjs/common';
import type { TenantContext } from './identity.types';
import type { TenantContextRequest } from './tenant-context.types';

export const TENANT_CONTEXT_REQUIRED = 'auth:tenant-context-required';

export const TenantScoped = () => SetMetadata(TENANT_CONTEXT_REQUIRED, true);

export const CurrentTenantContext = createParamDecorator(
  (_data: unknown, context: ExecutionContext): TenantContext => {
    const request = context.switchToHttp().getRequest<TenantContextRequest>();
    const tenantContext = request.tenantContext;

    if (!tenantContext) {
      throw new ForbiddenException({
        error: {
          code: 'TENANT_ACCESS_DENIED',
          message: 'An active tenant context is required.',
        },
      });
    }

    return tenantContext;
  },
);
