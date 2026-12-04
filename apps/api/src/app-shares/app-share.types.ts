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
