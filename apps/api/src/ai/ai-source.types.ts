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

export interface AiSourceMutationResult {
  readonly sourceId: string;
  readonly jobId: string;
  readonly applicationVersionId: string;
}

export interface AiSourceGrant {
  readonly id: string;
  readonly tenantId: string;
  readonly sourceApplicationId: string;
  readonly sourceId: string;
  readonly targetApplicationId: string;
  readonly targetApplicationVersionId: string;
  readonly appShareId: string;
  readonly status: 'active' | 'revoked';
  readonly revision: number;
  readonly approvedByMembershipId: string;
  readonly createdByMembershipId: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly revokedAt: Date | null;
}
