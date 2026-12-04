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

export interface FeatureModuleContext {
  readonly tenantId: string;
  readonly applicationId: string;
  readonly input: unknown;
}

export type FeatureModuleHandler = (
  context: FeatureModuleContext,
) => Promise<unknown>;

export interface FeatureModuleDefinition {
  readonly featureId: string;
  readonly version: number;
  readonly route: string;
  readonly permissions: readonly string[];
  readonly metric: string;
  readonly handler: FeatureModuleHandler;
}
