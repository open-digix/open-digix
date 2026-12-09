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

import { Injectable } from '@nestjs/common';
import type { AiWriteToolId } from './ai-write-tools';

/**
 * Keyword intent classification for AI write requests.
 * This is only a routing hint: it decides whether the question should go
 * to the action planner at all. The model-generated plan is still fully
 * validated server-side, and evidence text is never treated as an
 * instruction — a question that does not clearly ask for a write is
 * routed back to read-only ask.
 */
export type AiWriteIntent =
  | { readonly kind: 'write'; readonly tool: AiWriteToolId }
  | { readonly kind: 'read' }
  | { readonly kind: 'unclear' };

const CREATE_MATERIAL: readonly RegExp[] = [
  /thêm\s+vật\s+tư/i,
  /tạo\s+vật\s+tư/i,
  /tạo\s+mới\s+vật\s+tư/i,
  /nhập\s+vật\s+tư\s+mới/i,
  /add\s+material/i,
  /create\s+material/i,
];

const UPDATE_MATERIAL_NOTE: readonly RegExp[] = [
  /sửa\s+ghi\s+chú(\s+vật\s+tư)?/i,
  /cập\s+nhật\s+ghi\s+chú(\s+vật\s+tư)?/i,
  /đổi\s+ghi\s+chú(\s+vật\s+tư)?/i,
  /thay\s+đổi\s+ghi\s+chú(\s+vật\s+tư)?/i,
  /update\s+(the\s+)?material\s+note/i,
  /change\s+(the\s+)?material\s+note/i,
];

const CREATE_CUSTOMER: readonly RegExp[] = [
  /thêm\s+khách\s+hàng/i,
  /tạo\s+khách\s+hàng/i,
  /tạo\s+mới\s+khách\s+hàng/i,
  /add\s+customer/i,
  /create\s+(a\s+)?customer/i,
];

const CREATE_CONTACT: readonly RegExp[] = [
  /thêm\s+liên\s+hệ/i,
  /tạo\s+liên\s+hệ/i,
  /add\s+contact/i,
  /create\s+(a\s+)?contact/i,
];

const CREATE_OPPORTUNITY: readonly RegExp[] = [
  /thêm\s+cơ\s+hội/i,
  /tạo\s+cơ\s+hội/i,
  /add\s+opportunity/i,
  /create\s+(an?\s+)?opportunity/i,
];

const ADVANCE_OPPORTUNITY: readonly RegExp[] = [
  /chuyển\s+giai\s+đoạn\s+cơ\s+hội/i,
  /nâng\s+cấp\s+cơ\s+hội/i,
  /advance\s+(the\s+)?opportunity/i,
];

const CREATE_EMPLOYEE: readonly RegExp[] = [
  /thêm\s+nhân\s+viên/i,
  /thêm\s+(?:\d+|một)\s+nhân\s+viên/i,
  /tạo\s+(mới\s+)?nhân\s+viên/i,
  /tạo\s+(?:đề\s+xuất\s+)?(?:\d+|một)\s+nhân\s+viên/i,
  /add\s+(an?\s+)?employee/i,
  /create\s+(an?\s+)?employee/i,
];

const UPDATE_EMPLOYEE: readonly RegExp[] = [
  /sửa\s+(thông\s+tin\s+)?(liên\s+hệ\s+)?(của\s+)?nhân\s+viên/i,
  /cập\s+nhật\s+(thông\s+tin\s+)?(liên\s+hệ\s+)?(của\s+)?nhân\s+viên/i,
  /đổi\s+(email|số\s+điện\s+thoại|liên\s+hệ)\s+(của\s+)?nhân\s+viên/i,
  /cập\s+nhật\s+(email|số\s+điện\s+thoại|liên\s+hệ)\s+(của\s+)?nhân\s+viên/i,
  /update\s+(the\s+)?employee\s+(contact|email|phone)/i,
];

const CREATE_PURCHASE_REQUEST: readonly RegExp[] = [
  /tạo\s+yêu\s+cầu\s+mua/i,
  /thêm\s+yêu\s+cầu\s+mua/i,
  /create\s+(a\s+)?purchase\s+request/i,
];

const RECEIVE: readonly RegExp[] = [
  /nhập\s+kho/i,
  /nhận\s+hàng/i,
  /receive\s+(the\s+)?(purchase\s+request|goods)/i,
];

const CREATE_ATTENDANCE_REQUEST: readonly RegExp[] = [
  /tạo\s+(đơn\s+)?(xin\s+nghỉ|chấm\s+công|tăng\s+ca|điều\s+chỉnh\s+chấm\s+công)/i,
  /xin\s+nghỉ/i,
  /create\s+(an?\s+)?(leave|attendance|overtime)\s+request/i,
];

const CREATE_PAYROLL_PERIOD: readonly RegExp[] = [
  /tạo\s+kỳ\s+lương/i,
  /mở\s+kỳ\s+lương/i,
  /create\s+(a\s+)?payroll\s+period/i,
];

const COMPUTE_PAYROLL: readonly RegExp[] = [
  /tính\s+lương/i,
  /chạy\s+lương/i,
  /compute\s+(a\s+)?payroll/i,
];

@Injectable()
export class AiWriteIntentService {
  classify(question: string): AiWriteIntent {
    const text = question.trim();
    if (!text) return { kind: 'unclear' };
    if (UPDATE_MATERIAL_NOTE.some((p) => p.test(text)))
      return { kind: 'write', tool: 'materials.update_note' };
    if (CREATE_MATERIAL.some((p) => p.test(text)))
      return { kind: 'write', tool: 'materials.create' };
    if (CREATE_CONTACT.some((p) => p.test(text)))
      return { kind: 'write', tool: 'contacts.create' };
    if (CREATE_CUSTOMER.some((p) => p.test(text)))
      return { kind: 'write', tool: 'customers.create' };
    if (ADVANCE_OPPORTUNITY.some((p) => p.test(text)))
      return { kind: 'write', tool: 'opportunities.advance' };
    if (CREATE_OPPORTUNITY.some((p) => p.test(text)))
      return { kind: 'write', tool: 'opportunities.create' };
    if (UPDATE_EMPLOYEE.some((p) => p.test(text)))
      return { kind: 'write', tool: 'employees.update' };
    if (CREATE_EMPLOYEE.some((p) => p.test(text)))
      return { kind: 'write', tool: 'employees.create' };
    if (CREATE_PURCHASE_REQUEST.some((p) => p.test(text)))
      return { kind: 'write', tool: 'purchase_requests.create_draft' };
    if (RECEIVE.some((p) => p.test(text)))
      return { kind: 'write', tool: 'receipts.receive' };
    if (CREATE_ATTENDANCE_REQUEST.some((p) => p.test(text)))
      return { kind: 'write', tool: 'attendance.create_request' };
    if (CREATE_PAYROLL_PERIOD.some((p) => p.test(text)))
      return { kind: 'write', tool: 'payroll.create_period' };
    if (COMPUTE_PAYROLL.some((p) => p.test(text)))
      return { kind: 'write', tool: 'payroll.compute_run' };
    // Destructive verbs are never routed to the planner without an
    // explicit, already-validated plan: soft-delete always needs a
    // second approver, so a bare chat sentence must not create one.
    if (/xóa|xoá|delete|remove/i.test(text)) return { kind: 'unclear' };
    return { kind: 'read' };
  }
}
