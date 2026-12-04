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

import { applyDecorators, SetMetadata } from '@nestjs/common';
import { TenantScoped } from './tenant-context.decorator';

export const REQUIRED_APP_PERMISSION = 'auth:required-app-permission';

const PERMISSION_PATTERN = /^[a-z][a-z0-9_-]{1,63}(\.[a-z][a-z0-9_-]{1,63})+$/;

export interface AppPermissionRequirement {
  readonly permission: string;
  readonly appIdParam: string;
}

export function RequireAppPermission(permission: string, appIdParam = 'appId') {
  const normalizedPermission = permission.trim().toLowerCase();
  const normalizedAppIdParam = appIdParam.trim();

  if (!PERMISSION_PATTERN.test(normalizedPermission)) {
    throw new Error(`Invalid application permission: ${permission}`);
  }
  if (!/^[a-zA-Z][a-zA-Z0-9_]*$/.test(normalizedAppIdParam)) {
    throw new Error(`Invalid application id route parameter: ${appIdParam}`);
  }

  return applyDecorators(
    TenantScoped(),
    SetMetadata(REQUIRED_APP_PERMISSION, {
      permission: normalizedPermission,
      appIdParam: normalizedAppIdParam,
    } satisfies AppPermissionRequirement),
  );
}
