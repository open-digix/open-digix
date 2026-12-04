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

export interface AppAuthorizationApplication {
  readonly id: string;
  readonly status: string;
}

export interface AppAuthorizationMembership {
  readonly roleCodes: readonly string[];
  readonly permissions: readonly string[];
}

export interface AppAuthorizationDataSource {
  findApplication(
    tenantId: string,
    applicationId: string,
  ): Promise<AppAuthorizationApplication | null>;
  findMembershipAccess(
    tenantId: string,
    applicationId: string,
    membershipId: string,
  ): Promise<AppAuthorizationMembership>;
}

export interface AppAuthorizationInput {
  readonly tenantId: string;
  readonly applicationId: string;
  readonly membershipId: string;
}

export interface AppAuthorizationResult {
  readonly tenantId: string;
  readonly applicationId: string;
  readonly membershipId: string;
  readonly applicationStatus: string;
  readonly roleCodes: readonly string[];
  readonly permissions: readonly string[];
}

export const APP_AUTHORIZATION_REPOSITORY = Symbol(
  'APP_AUTHORIZATION_REPOSITORY',
);
