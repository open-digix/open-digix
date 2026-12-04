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

import { Logger } from '@nestjs/common';
import {
  DenySharedSourceResolver,
  type AiScope,
  type ResolvedSharedSource,
  type SharedSourceResolver,
} from './ai.types';

const STUB_LABEL = 'STUB – chờ B13c';

function scopeKey(scope: AiScope): string {
  return JSON.stringify([
    scope.tenantId,
    scope.applicationId,
    scope.applicationVersionId,
    scope.membershipId,
  ]);
}

/** Explicit test double, never an authorization provider for demo/production. */
export class StubSharedSourceResolver implements SharedSourceResolver {
  private readonly sources = new Map<
    string,
    Map<string, ResolvedSharedSource>
  >();

  constructor() {
    Logger.warn(
      `${STUB_LABEL}: shared sources are denied unless test fixtures are loaded`,
    );
  }

  /** Only tests may preload scoped fixtures. Never expose this via HTTP or DI config. */
  loadTestSources(
    scope: AiScope,
    references: readonly ResolvedSharedSource[],
  ): void {
    this.requireTestMode();
    this.sources.set(
      scopeKey(scope),
      new Map(references.map((ref) => [ref.sourceId, { ...ref }])),
    );
  }

  revokeTestSource(scope: AiScope, sourceId: string): void {
    this.requireTestMode();
    this.sources.get(scopeKey(scope))?.delete(sourceId);
  }

  discover(scope: AiScope): Promise<readonly ResolvedSharedSource[]> {
    if (process.env.NODE_ENV !== 'test' || process.env.APP_ENV === 'demo')
      return Promise.resolve([]);
    return Promise.resolve([
      ...(this.sources.get(scopeKey(scope))?.values() ?? []),
    ]);
  }

  resolve(
    scope: AiScope,
    requestedSourceIds: readonly string[],
  ): Promise<readonly ResolvedSharedSource[]> {
    if (process.env.NODE_ENV !== 'test' || process.env.APP_ENV === 'demo')
      return Promise.resolve([]);
    const available = this.sources.get(scopeKey(scope));
    if (!available) return Promise.resolve([]);
    return Promise.resolve(
      [...new Set(requestedSourceIds)].flatMap((id) => {
        const ref = available.get(id);
        return ref ? [{ ...ref }] : [];
      }),
    );
  }

  recheck(
    scope: AiScope,
    references: readonly ResolvedSharedSource[],
  ): Promise<readonly ResolvedSharedSource[]> {
    if (process.env.NODE_ENV !== 'test' || process.env.APP_ENV === 'demo')
      return Promise.resolve([]);
    const available = this.sources.get(scopeKey(scope));
    if (!available) return Promise.resolve([]);
    return Promise.resolve(
      references.flatMap((ref) => {
        const current = available.get(ref.sourceId);
        return current &&
          current.version === ref.version &&
          current.authRevision === ref.authRevision &&
          current.ownerApplicationId === ref.ownerApplicationId &&
          current.policyStamp === ref.policyStamp
          ? [{ ...current }]
          : [];
      }),
    );
  }

  private requireTestMode(): void {
    if (process.env.NODE_ENV !== 'test' || process.env.APP_ENV === 'demo') {
      throw new Error(`${STUB_LABEL}: fixtures are test-only`);
    }
  }
}

/** The B13a deny provider is also temporary: neither may enter a demo. */
export function isTemporarySharedSourceResolver(
  resolver: SharedSourceResolver,
): boolean {
  return (
    resolver instanceof DenySharedSourceResolver ||
    resolver instanceof StubSharedSourceResolver
  );
}

export function requireDemoSafeSharedSourceResolver(
  resolver: SharedSourceResolver,
  env: NodeJS.ProcessEnv = process.env,
): SharedSourceResolver {
  if (
    (env.APP_ENV === 'demo' || env.NODE_ENV === 'demo') &&
    isTemporarySharedSourceResolver(resolver)
  ) {
    throw new Error(`${STUB_LABEL}: demo requires the real B13c resolver`);
  }
  return resolver;
}
