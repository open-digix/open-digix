import { Injectable } from '@nestjs/common';
import {
  BuilderApplicationRepository,
  type AccessibleBuilderApplication,
  type CreatedBuilderApplication,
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
  readonly startingPoint?: 'erp' | 'crm' | 'blank';
  readonly presetVersion?: number;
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
}
