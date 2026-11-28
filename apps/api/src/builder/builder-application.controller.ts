import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import type { TenantContext } from '../identity/identity.types';
import { RequireRoles } from '../identity/roles.decorator';
import {
  CurrentTenantContext,
  TenantScoped,
} from '../identity/tenant-context.decorator';
import { BuilderApplicationService } from './builder-application.service';
import { parseCreateBuilderApplicationBody } from './create-builder-application.input';

export interface CreatedBuilderApplicationResponse {
  readonly appId: string;
  readonly appKey: string;
  readonly name: string;
  readonly status: 'draft';
  readonly version: number;
  readonly versionStatus: 'draft';
  readonly lockVersion: number;
  readonly schemaVersion?: '2.5';
  readonly pinnedCatalogVersion?: string;
}

export interface BuilderApplicationListItemResponse {
  readonly appId: string;
  readonly appKey: string;
  readonly name: string;
  readonly status: string;
  readonly schemaVersion: string;
  readonly version: number;
  readonly versionStatus: string;
  readonly lockVersion: number;
  readonly snapshotChecksum: string;
  readonly pinnedCatalogVersion: string | null;
}

@Controller('v1/apps')
export class BuilderApplicationController {
  constructor(private readonly applications: BuilderApplicationService) {}

  @Get()
  @TenantScoped()
  async list(
    @CurrentTenantContext() context: TenantContext,
  ): Promise<readonly BuilderApplicationListItemResponse[]> {
    const applications = await this.applications.listAccessibleApplications(
      context.membership.tenant.id,
      context.membership.id,
    );

    return applications.map((application) => ({
      appId: application.appId,
      appKey: application.appKey,
      name: application.name,
      status: application.appStatus,
      schemaVersion: application.schemaVersion,
      version: application.version,
      versionStatus: application.versionStatus,
      lockVersion: application.lockVersion,
      snapshotChecksum: application.snapshotChecksum,
      pinnedCatalogVersion: application.pinnedCatalogVersion,
    }));
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequireRoles('designer', 'tenant_admin')
  async create(
    @Body() body: unknown,
    @CurrentTenantContext() context: TenantContext,
  ): Promise<CreatedBuilderApplicationResponse> {
    const input = parseCreateBuilderApplicationBody(body);
    if (input.templateKey) {
      throw new BadRequestException({
        error: {
          code: 'APP_TEMPLATE_NOT_AVAILABLE',
          message: `Application template '${input.templateKey}' is not available yet.`,
        },
      });
    }

    const created = await this.applications.createBlankDraft({
      tenantId: context.membership.tenant.id,
      createdByMembershipId: context.membership.id,
      appKey: input.appKey,
      name: input.name,
      goal: input.goal,
      departmentRefs: input.departmentRefs,
      ...(input.schemaVersion
        ? {
            schemaVersion: input.schemaVersion,
            ...(input.startingPoint
              ? { startingPoint: input.startingPoint }
              : {}),
            ...(input.presetVersion !== undefined
              ? { presetVersion: input.presetVersion }
              : {}),
          }
        : {}),
    });

    return {
      appId: created.appId,
      appKey: created.appKey,
      name: created.name,
      status: created.status,
      version: created.version,
      versionStatus: created.versionStatus,
      lockVersion: created.lockVersion,
      ...(input.schemaVersion ? { schemaVersion: input.schemaVersion } : {}),
    };
  }
}
