/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { Module } from '@nestjs/common';
import { AppV2Validator } from './app-v2.validator';

@Module({
  providers: [AppV2Validator],
  exports: [AppV2Validator],
})
export class ValidatorModule {}
