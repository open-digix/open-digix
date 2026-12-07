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
import {
  BuilderApplicationNotFoundError,
  BuilderBaseVersionNotPublishedError,
  BuilderBaseVersionNotFoundError,
  BuilderDraftVersionExistsError,
  BuilderApplicationRepository,
  type AccessibleBuilderApplication,
  type CreatedBuilderApplication,
  type CreatedBuilderDraftVersion,
} from './builder-application.repository';
import { builderJsonChecksum } from './builder-checksum';
import { BUILDER_SCHEMA_VERSION } from './builder.types';
import { CatalogService } from '../catalog/catalog.service';

export interface CreateBlankBuilderApplicationCommand {
  readonly tenantId: string;
  readonly createdByMembershipId: string;
  readonly appKey: string;
  readonly name: string;
  readonly goal?: string;
  readonly departmentRefs?: readonly string[];
  readonly schemaVersion?: '2.5';
  readonly startingPoint?: 'erp' | 'crm' | 'hr' | 'blank';
  readonly presetVersion?: number;
}

export interface CreateBuilderDraftVersionCommand {
  readonly tenantId: string;
  readonly applicationId: string;
  readonly baseVersion: number;
  readonly createdByMembershipId: string;
}

@Injectable()
export class BuilderApplicationService {
  constructor(
    private readonly repository: BuilderApplicationRepository,
    private readonly catalog: CatalogService,
  ) {}

  createBlankDraft(
    command: CreateBlankBuilderApplicationCommand,
  ): Promise<CreatedBuilderApplication> {
    const isV25 = command.schemaVersion === '2.5';
    const preset =
      isV25 && command.startingPoint
        ? this.catalog.getPreset(command.startingPoint)
        : undefined;
    if (
      command.presetVersion !== undefined &&
      preset &&
      preset.version !== command.presetVersion
    ) {
      throw new Error('Requested Builder preset version is not available');
    }
    const initialDefinition = isV25
      ? {
          schemaVersion: '2.5' as const,
          tenantId: command.tenantId,
          appId: '__assigned_after_insert__',
          version: 1,
          name: command.name,
          ...(command.startingPoint
            ? { startingPoint: command.startingPoint }
            : {}),
          features:
            preset?.suggestedFeatures.map((id) => ({ id, version: 1 })) ?? [],
          roles: [],
          pages: [],
        }
      : {};

    return this.repository.createDraft({
      tenantId: command.tenantId,
      createdByMembershipId: command.createdByMembershipId,
      appKey: command.appKey,
      name: command.name,
      goal: command.goal,
      departmentRefs: command.departmentRefs ?? [],
      schemaVersion: isV25 ? '2.5' : BUILDER_SCHEMA_VERSION,
      initialDefinition,
      definitionChecksum: builderJsonChecksum(initialDefinition),
      ...(isV25
        ? {
            pinnedCatalogVersion: this.catalog.getFeatures().catalogVersion,
            ...(command.presetVersion !== undefined
              ? { presetVersion: command.presetVersion }
              : {}),
          }
        : {}),
    });
  }

  listAccessibleApplications(
    tenantId: string,
    membershipId: string,
  ): Promise<readonly AccessibleBuilderApplication[]> {
    return this.repository.listAccessibleApplications(tenantId, membershipId);
  }

  async createDraftVersion(
    command: CreateBuilderDraftVersionCommand,
  ): Promise<CreatedBuilderDraftVersion> {
    try {
      return await this.repository.createDraftVersion(command);
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      if (error instanceof BuilderApplicationNotFoundError) {
        throw new NotFoundException({
          error: {
            code: 'APPLICATION_NOT_FOUND',
            message: 'Application was not found in the active tenant.',
          },
        });
      }
      if (error instanceof BuilderBaseVersionNotFoundError) {
        throw new NotFoundException({
          error: {
            code: 'BASE_VERSION_NOT_FOUND',
            message: 'The requested base version was not found.',
          },
        });
      }
      if (error instanceof BuilderBaseVersionNotPublishedError) {
        throw new UnprocessableEntityException({
          error: {
            code: 'BASE_VERSION_NOT_PUBLISHED',
            message:
              'A new draft can only be created from a published version.',
          },
        });
      }
      if (error instanceof BuilderDraftVersionExistsError) {
        throw new ConflictException({
          error: {
            code: 'VERSION_ALREADY_EXISTS',
            message:
              'The next draft version already exists for this application.',
          },
        });
      }
      throw error;
    }
  }

  async retireApplication(
    tenantId: string,
    applicationId: string,
  ): Promise<{ readonly appId: string; readonly status: 'retired' }> {
    try {
      return await this.repository.retireApplication(tenantId, applicationId);
    } catch (error) {
      if (error instanceof BuilderApplicationNotFoundError) {
        throw new NotFoundException({
          error: {
            code: 'APPLICATION_NOT_FOUND',
            message: 'Application was not found in the active tenant.',
          },
        });
      }
      throw error;
    }
  }
}
