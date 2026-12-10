/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

const TECHNICAL_LABELS: readonly [string, string][] = [
  ['erp.materials.materials.read', 'xem vật tư'],
  ['erp.materials.materials.create', 'tạo vật tư'],
  ['erp.materials.materials.update_note', 'sửa ghi chú vật tư'],
  ['erp.purchase_requests.requests.read', 'xem yêu cầu mua hàng'],
  ['erp.purchase_requests.requests.create', 'tạo yêu cầu mua hàng'],
  ['erp.purchase_requests.requests.submit', 'gửi yêu cầu mua hàng'],
  ['erp.purchase_requests.requests.approve', 'phê duyệt yêu cầu mua hàng'],
  ['erp.purchase_requests.requests.reject', 'từ chối yêu cầu mua hàng'],
  ['erp.inventory.receipts.read', 'xem phiếu nhập kho'],
  ['erp.inventory.receipts.receive', 'nhận hàng vào kho'],
  ['erp.inventory.stock.read', 'xem tồn kho'],
  ['crm.customers.customers.read', 'xem khách hàng'],
  ['crm.customers.customers.create', 'tạo khách hàng'],
  ['crm.customers.contacts.read', 'xem liên hệ'],
  ['crm.opportunities.opportunities.read', 'xem cơ hội bán hàng'],
  ['crm.opportunities.opportunities.advance', 'chuyển giai đoạn cơ hội'],
  ['hr.employees.employees.read', 'xem nhân viên'],
  ['hr.employees.employees.create', 'tạo nhân viên'],
  ['hr.employees.employees.update', 'cập nhật nhân viên'],
  ['hr.employees.employees.delete', 'xóa nhân viên'],
  ['erp.materials', 'quản lý vật tư'],
  ['erp.purchase_requests', 'yêu cầu mua hàng'],
  ['erp.inventory', 'quản lý kho và nhập hàng'],
  ['crm.customers', 'quản lý khách hàng và liên hệ'],
  ['crm.opportunities', 'cơ hội bán hàng'],
  ['hr.employees', 'quản lý nhân sự'],
  ['published_config', 'cấu hình đã xuất bản'],
  ['runtime_data', 'dữ liệu nghiệp vụ'],
  ['builder_records', 'dữ liệu tùy biến'],
];

const TECHNICAL_IDENTIFIER =
  /\b(?:erp|crm|hr|ai)\.[a-z0-9_]+(?:\.[a-z0-9_]+)*\b/gi;

/** Removes internal feature, permission and source identifiers from model text. */
export function sanitizeAiAnswerText(text: string): string {
  let result = text;
  for (const [identifier, label] of TECHNICAL_LABELS) {
    result = result.split(identifier).join(label);
  }

  return result
    .replace(/\s*\(\s*`?(?:erp|crm|hr|ai)\.[^)`\s]+`?\s*\)/gi, '')
    .replace(TECHNICAL_IDENTIFIER, 'chức năng tương ứng');
}
