/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

export interface OptimisticUpdateCommand<T> {
  readonly expectedVersion: number;
  readonly updateIfVersionMatches: (
    expectedVersion: number,
  ) => Promise<T | null>;
  readonly getCurrentVersion: () => Promise<number | null>;
}
