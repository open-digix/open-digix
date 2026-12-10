/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { Injectable } from '@nestjs/common';
import type {
  AiScope,
  ResolvedSharedSource,
  SharedSourceResolver,
} from './ai.types';
import { AiSourceGrantRepository } from './ai-source-grant.repository';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function safeSourceIds(sourceIds: readonly string[]): string[] {
  return [
    ...new Set(
      sourceIds.filter(
        (sourceId): sourceId is string =>
          typeof sourceId === 'string' && UUID_PATTERN.test(sourceId),
      ),
    ),
  ];
}

@Injectable()
export class SharedSourceResolverService implements SharedSourceResolver {
  constructor(private readonly repository: AiSourceGrantRepository) {}

  discover(scope: AiScope): Promise<readonly ResolvedSharedSource[]> {
    return this.repository.findEligible(scope, null);
  }

  resolve(
    scope: AiScope,
    requestedSourceIds: readonly string[],
  ): Promise<readonly ResolvedSharedSource[]> {
    return this.repository.findEligible(
      scope,
      safeSourceIds(requestedSourceIds),
    );
  }

  async recheck(
    scope: AiScope,
    references: readonly ResolvedSharedSource[],
  ): Promise<readonly ResolvedSharedSource[]> {
    if (references.length === 0) return [];
    const current = await this.repository.findEligible(
      scope,
      safeSourceIds(references.map((reference) => reference.sourceId)),
    );
    const bySource = new Map(
      current.map((reference) => [
        `${reference.sourceId}:${reference.policyStamp}`,
        reference,
      ]),
    );
    return references.filter((reference) => {
      const live = bySource.get(
        `${reference.sourceId}:${reference.policyStamp}`,
      );
      return Boolean(
        live &&
        live.version === reference.version &&
        live.authRevision === reference.authRevision &&
        live.ownerApplicationId === reference.ownerApplicationId,
      );
    });
  }
}
