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

export interface IdempotencyScope {
  readonly tenantId: string;
  readonly applicationId: string;
  readonly actorMembershipId: string;
  readonly action: string;
  readonly idempotencyKey: string;
}

export type IdempotencyStatus = 'in_progress' | 'completed' | 'failed';

export interface IdempotencyRecord {
  readonly id: string;
  readonly scope: IdempotencyScope;
  readonly requestHash: string;
  readonly status: IdempotencyStatus;
  readonly responseStatus: number | null;
  readonly responseBody: unknown;
}

export interface IdempotencyClaimed {
  readonly kind: 'claimed';
  readonly requestHash: string;
}

export interface IdempotencyReplay {
  readonly kind: 'replay';
  readonly status: IdempotencyStatus;
  readonly responseStatus: number;
  readonly responseBody: unknown;
}

export type IdempotencyClaim = IdempotencyClaimed | IdempotencyReplay;
