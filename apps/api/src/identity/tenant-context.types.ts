/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import type { AuthenticatedRequest } from '../auth/auth.types';
import type { TenantContext } from './identity.types';

export interface TenantContextRequest extends AuthenticatedRequest {
  tenantContext?: TenantContext;
}
