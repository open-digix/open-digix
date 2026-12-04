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

export const REQUIRED_ROLES = 'auth:required-roles';
const ROLE_CODE_PATTERN = /^[a-z][a-z0-9_-]{1,63}$/;

export function RequireRoles(...roles: string[]) {
  const normalizedRoles = [
    ...new Set(roles.map((role) => role.trim().toLowerCase())),
  ].filter(Boolean);

  if (normalizedRoles.length === 0) {
    throw new Error('RequireRoles needs at least one role code');
  }

  if (normalizedRoles.some((role) => !ROLE_CODE_PATTERN.test(role))) {
    throw new Error('RequireRoles received an invalid role code');
  }

  return applyDecorators(
    TenantScoped(),
    SetMetadata(REQUIRED_ROLES, normalizedRoles),
  );
}
