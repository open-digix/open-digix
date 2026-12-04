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

export interface ReceiveInventoryBody {
  readonly requestId: string;
  readonly expectedVersion: number;
}

export interface InventoryReceiptLine {
  readonly materialId: string;
  readonly quantity: number;
}

export interface InventoryReceiptRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly applicationId: string;
  readonly applicationVersionId: string;
  readonly purchaseRequestId: string;
  readonly approvedByMembershipId: string;
  readonly receivedByMembershipId: string;
  readonly createdAt: Date;
  readonly lines: readonly InventoryReceiptLine[];
}

export interface InventoryReceiptListCursor {
  readonly createdAt: string;
  readonly id: string;
}

export interface InventoryReceiptListResult {
  readonly items: readonly InventoryReceiptRecord[];
  readonly nextCursor: string | null;
}

export interface StockItem {
  readonly materialId: string;
  readonly sku: string;
  readonly name: string;
  readonly unit: string;
  readonly quantity: number;
}

export interface StockListCursor {
  readonly sku: string;
  readonly id: string;
}

export interface StockListResult {
  readonly items: readonly StockItem[];
  readonly nextCursor: string | null;
}
