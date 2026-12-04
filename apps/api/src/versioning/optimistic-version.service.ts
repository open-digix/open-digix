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

import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { OptimisticUpdateCommand } from './optimistic-version.types';

@Injectable()
export class OptimisticVersionService {
  async update<T>(command: OptimisticUpdateCommand<T>): Promise<T> {
    validateExpectedVersion(command.expectedVersion);

    const updated = await command.updateIfVersionMatches(
      command.expectedVersion,
    );
    if (updated !== null) {
      return updated;
    }

    const currentVersion = await command.getCurrentVersion();
    if (currentVersion === null) {
      throw new NotFoundException({
        error: {
          code: 'VERSIONED_RESOURCE_NOT_FOUND',
          message: 'The versioned resource was not found.',
        },
      });
    }

    throw new ConflictException({
      error: {
        code: 'VERSION_CONFLICT',
        message: 'The resource has been modified. Please reload and try again.',
        expectedVersion: command.expectedVersion,
        currentVersion,
      },
    });
  }
}

function validateExpectedVersion(expectedVersion: number): void {
  if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
    throw new UnprocessableEntityException({
      error: {
        code: 'INVALID_EXPECTED_VERSION',
        message: 'expectedVersion must be a positive integer.',
      },
    });
  }
}
