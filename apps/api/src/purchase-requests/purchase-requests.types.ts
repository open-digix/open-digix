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

export type PurchaseRequestStatus =
  'draft' | 'submitted' | 'approved' | 'rejected';

export interface PurchaseRequestLineInput {
  readonly materialId: string;
  readonly quantity: number;
}

export interface CreatePurchaseRequestBody {
  readonly businessRecordId?: string;
  readonly lines: readonly PurchaseRequestLineInput[];
}

export interface PurchaseRequestActionBody {
  readonly expectedVersion: number;
}

export interface RejectPurchaseRequestBody extends PurchaseRequestActionBody {
  readonly reason: string;
}

export interface PurchaseRequestLineRecord extends PurchaseRequestLineInput {
  readonly id: string;
}

export interface PurchaseRequestRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly applicationId: string;
  readonly applicationVersionId: string;
  readonly businessRecordId: string;
  readonly requesterMembershipId: string;
  readonly approverMembershipId: string | null;
  readonly status: PurchaseRequestStatus;
  readonly rejectionReason: string | null;
  readonly lockVersion: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly submittedAt: Date | null;
  readonly decidedAt: Date | null;
  readonly lines: readonly PurchaseRequestLineRecord[];
}

export interface PurchaseRequestListCursor {
  readonly createdAt: string;
  readonly id: string;
}

export interface PurchaseRequestListResult {
  readonly items: readonly PurchaseRequestRecord[];
  readonly nextCursor: string | null;
}

export interface PurchaseRequestTaskSummary {
  readonly taskId: string;
  readonly purchaseRequestId: string;
  readonly businessRecordId: string;
  readonly requestStatus: PurchaseRequestStatus;
  readonly requestVersion: number;
  readonly roleCode: string;
  readonly assigneeMembershipId: string | null;
  readonly createdAt: Date;
  readonly dueAt: Date | null;
}

export interface PurchaseRequestTaskListResult {
  readonly items: readonly PurchaseRequestTaskSummary[];
}
