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
import { AiModule } from './ai.module';
import {
  DenySharedSourceResolver,
  SHARED_SOURCE_RESOLVER,
  type AiScope,
  type ResolvedSharedSource,
  type SharedSourceResolver,
} from './ai.types';
import {
  isTemporarySharedSourceResolver,
  requireDemoSafeSharedSourceResolver,
  StubSharedSourceResolver,
} from './stub-shared-source.resolver';
import { sharedSourceResolverContract } from '../../test/contracts/shared-source-resolver.contract';

const scope: AiScope = {
  tenantId: 'tenant',
  applicationId: 'app',
  applicationVersionId: 'version',
  membershipId: 'member',
};
const allowed: ResolvedSharedSource = {
  sourceId: 'source-1',
  version: 1,
  authRevision: 2,
  ownerApplicationId: 'owner-app',
  policyStamp: 'policy-2',
};

sharedSourceResolverContract('STUB – chờ B13c (test-only fixtures)', () => {
  const resolver = new StubSharedSourceResolver();
  resolver.loadTestSources(scope, [allowed]);
  return Promise.resolve({
    resolver,
    scope,
    allowed,
    revoke: () => {
      resolver.revokeTestSource(scope, allowed.sourceId);
      return Promise.resolve();
    },
    cleanup: () => Promise.resolve(),
  });
});

describe('temporary shared source providers', () => {
  it('defaults to empty and logs its temporary status without source data', async () => {
    const warn = jest.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    try {
      const stub = new StubSharedSourceResolver();
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('STUB – chờ B13c'),
      );
      expect(await stub.resolve(scope, [allowed.sourceId])).toEqual([]);
      expect(await stub.recheck(scope, [allowed])).toEqual([]);
    } finally {
      warn.mockRestore();
    }
  });

  it('allows fixtures only in test mode, never production', async () => {
    const stub = new StubSharedSourceResolver();
    const previous = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'production';
      expect(() => stub.loadTestSources(scope, [allowed])).toThrow('test-only');
      expect(() => stub.revokeTestSource(scope, allowed.sourceId)).toThrow(
        'test-only',
      );
      expect(await stub.resolve(scope, [allowed.sourceId])).toEqual([]);
      expect(await stub.recheck(scope, [allowed])).toEqual([]);
    } finally {
      process.env.NODE_ENV = previous;
    }
  });

  it('denies fixtures in demo even if the test runner sets NODE_ENV=test', async () => {
    const stub = new StubSharedSourceResolver();
    stub.loadTestSources(scope, [allowed]);
    const previous = process.env.APP_ENV;
    try {
      process.env.APP_ENV = 'demo';
      expect(() => stub.loadTestSources(scope, [allowed])).toThrow('test-only');
      expect(await stub.resolve(scope, [allowed.sourceId])).toEqual([]);
      expect(await stub.recheck(scope, [allowed])).toEqual([]);
    } finally {
      process.env.APP_ENV = previous;
    }
  });

  it('rejects both temporary providers at demo startup', () => {
    const deny = new DenySharedSourceResolver();
    const stub = new StubSharedSourceResolver();
    for (const resolver of [deny, stub]) {
      expect(isTemporarySharedSourceResolver(resolver)).toBe(true);
      expect(() =>
        requireDemoSafeSharedSourceResolver(resolver, { APP_ENV: 'demo' }),
      ).toThrow('STUB – chờ B13c');
      expect(() =>
        requireDemoSafeSharedSourceResolver(resolver, { NODE_ENV: 'demo' }),
      ).toThrow('STUB – chờ B13c');
      expect(
        requireDemoSafeSharedSourceResolver(resolver, {
          APP_ENV: 'development',
        }),
      ).toBe(resolver);
    }
    const real: SharedSourceResolver = {
      discover: () => Promise.resolve([]),
      resolve: () => Promise.resolve([]),
      recheck: () => Promise.resolve([]),
    };
    expect(requireDemoSafeSharedSourceResolver(real, { APP_ENV: 'demo' })).toBe(
      real,
    );
  });

  it('wires the demo gate to the default AI module provider', () => {
    const providers = Reflect.getMetadata('providers', AiModule) as {
      provide?: symbol;
      useFactory?: (repository: unknown) => SharedSourceResolver;
    }[];
    const factory = providers.find(
      (provider) => provider.provide === SHARED_SOURCE_RESOLVER,
    )?.useFactory;
    expect(factory).toBeDefined();
    const previous = process.env.APP_ENV;
    try {
      process.env.APP_ENV = 'demo';
      const resolver = factory!({ findEligible: jest.fn() });
      expect(resolver).toBeDefined();
      expect(isTemporarySharedSourceResolver(resolver)).toBe(false);
    } finally {
      process.env.APP_ENV = previous;
    }
  });
});
