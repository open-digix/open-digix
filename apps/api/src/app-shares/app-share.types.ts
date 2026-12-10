/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

export type AppShareStatus = 'active' | 'revoked';

export interface AppShareRecordScope {
  readonly type: 'ids';
  readonly ids: readonly string[];
}

export interface AppShare {
  readonly id: string;
  readonly tenantId: string;
  readonly sourceApplicationId: string;
  readonly targetApplicationId: string;
  readonly resourceType: string;
  readonly allowedActions: readonly ('read' | 'write')[];
  readonly writeActions: readonly string[];
  readonly recordScope: AppShareRecordScope;
  readonly targetRoles: readonly string[];
  readonly status: AppShareStatus;
  readonly revision: number;
  readonly createdByMembershipId: string;
  readonly approvedByMembershipId: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly revokedAt: Date | null;
}

export interface AppShareMutationInput {
  readonly sourceApplicationId: string;
  readonly targetApplicationId: string;
  readonly resourceType: string;
  readonly allowedActions: readonly ('read' | 'write')[];
  readonly writeActions: readonly string[];
  readonly recordIds: readonly string[];
  readonly targetRoles: readonly string[];
}

export interface AppShareUpdateInput {
  readonly resourceType: string;
  readonly allowedActions: readonly ('read' | 'write')[];
  readonly writeActions: readonly string[];
  readonly recordIds: readonly string[];
  readonly targetRoles: readonly string[];
  readonly expectedRevision: number;
}

export interface SharedMaterialSummary {
  readonly id: string;
  readonly sku: string;
  readonly name: string;
  readonly unit: string;
  readonly note: string | null;
  readonly version: number;
}

export interface IncomingAppShare extends AppShare {
  readonly sourceApplicationName: string;
  readonly recordSummaries: readonly SharedMaterialSummary[];
}
