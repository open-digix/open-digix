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

import type {
  AiScope,
  ResolvedSharedSource,
  SharedSourceResolver,
} from '../../src/ai/ai.types';

/** B13c must run this suite unchanged with live DB grant/share fixtures.
 * The harness is responsible for its own setup/cleanup and revocation.
 */
export interface SharedSourceResolverContractHarness {
  readonly resolver: SharedSourceResolver;
  readonly scope: AiScope;
  readonly allowed: ResolvedSharedSource;
  revoke(): Promise<void>;
  cleanup(): Promise<void>;
}

export function sharedSourceResolverContract(
  name: string,
  setup: () => Promise<SharedSourceResolverContractHarness>,
): void {
  describe(`SharedSourceResolver contract: ${name}`, () => {
    let harness: SharedSourceResolverContractHarness;

    beforeEach(async () => {
      harness = await setup();
    });

    afterEach(async () => {
      await harness.cleanup();
    });

    it('resolves only requested sources in the exact caller scope', async () => {
      const { resolver, scope, allowed } = harness;
      expect(await resolver.resolve(scope, ['not-granted'])).toEqual([]);
      expect(await resolver.resolve(scope, [allowed.sourceId])).toEqual([
        allowed,
      ]);
      expect(
        await resolver.resolve({ ...scope, tenantId: 'other-tenant' }, [
          allowed.sourceId,
        ]),
      ).toEqual([]);
      expect(
        await resolver.resolve({ ...scope, applicationId: 'other-app' }, [
          allowed.sourceId,
        ]),
      ).toEqual([]);
      expect(
        await resolver.resolve({ ...scope, membershipId: 'other-member' }, [
          allowed.sourceId,
        ]),
      ).toEqual([]);
      expect(
        await resolver.resolve(
          { ...scope, applicationVersionId: 'other-version' },
          [allowed.sourceId],
        ),
      ).toEqual([]);
    });

    it('rechecks only supplied references against current policy', async () => {
      const { resolver, scope, allowed } = harness;
      expect(await resolver.recheck(scope, [allowed])).toEqual([allowed]);
      expect(
        await resolver.recheck(scope, [
          { ...allowed, policyStamp: 'stale-policy' },
          { ...allowed, authRevision: allowed.authRevision + 1 },
          { ...allowed, version: allowed.version + 1 },
          { ...allowed, ownerApplicationId: 'other-owner' },
          { ...allowed, sourceId: 'not-granted' },
        ]),
      ).toEqual([]);
      expect(
        await resolver.recheck(scope, [
          { ...allowed, policyStamp: 'stale-policy' },
          allowed,
        ]),
      ).toEqual([allowed]);
      expect(
        await resolver.recheck(
          { ...scope, applicationVersionId: 'other-version' },
          [allowed],
        ),
      ).toEqual([]);
      await harness.revoke();
      expect(await resolver.recheck(scope, [allowed])).toEqual([]);
      expect(await resolver.resolve(scope, [allowed.sourceId])).toEqual([]);
    });
  });
}
