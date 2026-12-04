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

import { ForbiddenException } from '@nestjs/common';
import type { AppAuthorizationService } from '../identity/app-authorization.service';
import {
  classifyRuntimeDomains,
  RuntimeAiContextProvider,
} from './runtime-ai-context.provider';

describe('RuntimeAiContextProvider', () => {
  const query = jest.fn();
  const requirePermission = jest.fn();
  const scope = {
    tenantId: 'tenant-id',
    applicationId: 'application-id',
    applicationVersionId: 'version-id',
    membershipId: 'membership-id',
  };
  let provider: RuntimeAiContextProvider;

  beforeEach(() => {
    jest.clearAllMocks();
    requirePermission.mockResolvedValue({});
    provider = new RuntimeAiContextProvider(
      { query } as never,
      { requirePermission } as unknown as AppAuthorizationService,
    );
  });

  it('classifies only supported ERP domains', () => {
    expect(classifyRuntimeDomains('Tồn kho và yêu cầu mua gần đây')).toEqual([
      'inventory',
      'purchase_requests',
    ]);
    expect(classifyRuntimeDomains('Chào bạn')).toEqual([]);
  });

  it('classifies product-code questions as material queries', () => {
    expect(
      classifyRuntimeDomains('Cho tôi thông tin về mã sản phẩm VT-UUY29-e'),
    ).toEqual(['materials']);
    expect(classifyRuntimeDomains('Tìm mã hàng đang có trong kho')).toEqual([
      'materials',
    ]);
  });

  it('returns version-scoped inventory evidence with live permission', async () => {
    query
      .mockResolvedValueOnce({ rows: [{ version: 2 }] })
      .mockResolvedValueOnce({
        rows: [
          {
            sku: 'MAT-001',
            name: 'Laptop',
            unit: 'cái',
            quantity: 12,
          },
        ],
      });

    const result = await provider.resolve(
      scope,
      'Tồn kho hiện tại là bao nhiêu?',
    );

    expect(result).toHaveLength(1);
    expect(result[0]?.domain).toBe('inventory');
    expect(result[0]?.sourceId).toBe('version-id');
    expect(result[0]?.sourceVersion).toBe(2);
    expect(result[0]?.content).toContain('MAT-001');
    expect(requirePermission).toHaveBeenCalledWith(
      expect.objectContaining({ applicationId: 'application-id' }),
      'erp.inventory.stock.read',
    );
    expect(query).toHaveBeenNthCalledWith(2, expect.any(String), [
      'tenant-id',
      'application-id',
      'version-id',
    ]);
  });

  it('fails closed when the role lacks the domain permission', async () => {
    query.mockResolvedValueOnce({ rows: [{ version: 2 }] });
    requirePermission.mockRejectedValueOnce(new ForbiddenException());

    await expect(provider.resolve(scope, 'Danh sách vật tư')).resolves.toEqual(
      [],
    );
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('rejects evidence after the published version changes', async () => {
    query.mockResolvedValueOnce({ rows: [{ version: 3 }] });

    await expect(
      provider.canRead(scope, {
        id: 'runtime-materials-version-id',
        sourceId: 'version-id',
        sourceVersion: 2,
        content: 'data',
        score: 0.95,
        title: 'Dữ liệu ERP · vật tư',
        domain: 'materials',
        requiredPermissions: ['erp.materials.materials.read'],
      }),
    ).resolves.toBe(false);
    expect(requirePermission).not.toHaveBeenCalled();
  });
});
