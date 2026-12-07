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
  BadRequestException,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { RequireAppPermission } from '../identity/app-permission.decorator';
import { parseAppId } from '../identity/app-role.input';
import type { TenantContext } from '../identity/identity.types';
import { CurrentTenantContext } from '../identity/tenant-context.decorator';
import type { UploadedMultipartFile } from '../storage/stored-file.controller';
import { StoredFileUploadInterceptor } from '../storage/stored-file-upload.interceptor';
import { EmployeeImportService } from './employee-import.service';

function scopedId(value: string, code: string, message: string): string {
  if (
    typeof value !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value,
    )
  )
    throw new BadRequestException({
      error: {
        code,
        message,
      },
    });
  return value.toLowerCase();
}

function importId(value: string): string {
  return scopedId(
    value,
    'INVALID_EMPLOYEE_IMPORT_ID',
    'Mã bản đối soát không hợp lệ.',
  );
}

@Controller('v1/apps/:appId/employees/imports')
export class EmployeeImportController {
  constructor(private readonly imports: EmployeeImportService) {}

  @Get()
  @RequireAppPermission('hr.employees.employees.create')
  list(
    @Param('appId') appId: string,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.imports.list(context.membership.tenant.id, parseAppId(appId));
  }

  @Post()
  @RequireAppPermission('hr.employees.employees.create')
  @UseInterceptors(StoredFileUploadInterceptor)
  upload(
    @Param('appId') appId: string,
    @Query('conversationId') conversationId: string | undefined,
    @UploadedFile() file: UploadedMultipartFile | undefined,
    @CurrentTenantContext() context: TenantContext,
  ) {
    if (!file)
      throw new BadRequestException({
        error: {
          code: 'FILE_REQUIRED',
          message: 'Vui lòng chọn tệp CSV hoặc XLSX.',
        },
      });
    return this.imports.upload({
      tenantId: context.membership.tenant.id,
      appId: parseAppId(appId),
      actorId: context.membership.id,
      file,
      conversationId:
        conversationId !== undefined
          ? scopedId(
              conversationId,
              'INVALID_AI_CONVERSATION_ID',
              'Mã cuộc trò chuyện không hợp lệ.',
            )
          : undefined,
    });
  }

  @Get(':importId')
  @RequireAppPermission('hr.employees.employees.create')
  get(
    @Param('appId') appId: string,
    @Param('importId') id: string,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.imports.get(
      context.membership.tenant.id,
      parseAppId(appId),
      importId(id),
    );
  }

  @Post(':importId/confirm')
  @RequireAppPermission('hr.employees.employees.create')
  confirm(
    @Param('appId') appId: string,
    @Param('importId') id: string,
    @CurrentTenantContext() context: TenantContext,
  ) {
    return this.imports.confirm(
      context.membership.tenant.id,
      parseAppId(appId),
      context.membership.id,
      importId(id),
    );
  }
}
