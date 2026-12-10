/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { Module } from '@nestjs/common';
import { OptimisticVersionService } from './optimistic-version.service';

@Module({
  providers: [OptimisticVersionService],
  exports: [OptimisticVersionService],
})
export class OptimisticVersionModule {}
