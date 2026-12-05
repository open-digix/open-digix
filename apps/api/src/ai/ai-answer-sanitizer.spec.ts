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
