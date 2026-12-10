/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { sanitizeAiAnswerText } from './ai-answer-sanitizer';

describe('sanitizeAiAnswerText', () => {
  it('replaces known internal feature and permission identifiers', () => {
    const result = sanitizeAiAnswerText(
      'Khách hàng (crm.customers), kho (erp.inventory), quyền `erp.purchase_requests.requests.approve`.',
    );

    expect(result).toContain('quản lý khách hàng và liên hệ');
    expect(result).toContain('quản lý kho và nhập hàng');
    expect(result).toContain('phê duyệt yêu cầu mua hàng');
    expect(result).not.toMatch(
      /crm\.customers|erp\.inventory|erp\.purchase_requests/,
    );
  });

  it('hides unknown internal identifiers instead of leaking them', () => {
    expect(sanitizeAiAnswerText('Nguồn crm.internal_records đang dùng.')).toBe(
      'Nguồn chức năng tương ứng đang dùng.',
    );
  });

  it('also removes HR permission identifiers from model output', () => {
    expect(
      sanitizeAiAnswerText(
        'Vai trò có hr.employees.employees.read trong hr.employees.',
      ),
    ).not.toMatch(/hr\.employees/);
  });
});
