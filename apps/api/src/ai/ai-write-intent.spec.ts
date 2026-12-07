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

import { AiWriteIntentService } from './ai-write-intent.service';

describe('AiWriteIntentService', () => {
  const intent = new AiWriteIntentService();

  it('routes a materials.create question to the planner', () => {
    expect(intent.classify('Thêm vật tư mới mã VT-1 tên Bàn ghế')).toEqual({
      kind: 'write',
      tool: 'materials.create',
    });
  });

  it('routes a materials.update_note question to the planner', () => {
    expect(intent.classify('Sửa ghi chú vật tư VT-1 thành "hàng mới"')).toEqual(
      { kind: 'write', tool: 'materials.update_note' },
    );
  });

  it('routes CRM and employee write questions', () => {
    expect(
      intent.classify('Thêm khách hàng mới mã KH-1 tên Công ty A'),
    ).toEqual({ kind: 'write', tool: 'customers.create' });
    expect(
      intent.classify('Cập nhật thông tin liên hệ của nhân viên NV-1'),
    ).toEqual({ kind: 'write', tool: 'employees.update' });
  });

  it('routes a purchase-request draft and a receipt request', () => {
    expect(intent.classify('Tạo yêu cầu mua 2 bàn ghế')).toEqual({
      kind: 'write',
      tool: 'purchase_requests.create_draft',
    });
    expect(intent.classify('Nhập kho yêu cầu mua đã duyệt')).toEqual({
      kind: 'write',
      tool: 'receipts.receive',
    });
  });

  it('routes attendance and payroll requests', () => {
    expect(intent.classify('Tạo đơn xin nghỉ phép ngày mai')).toEqual({
      kind: 'write',
      tool: 'attendance.create_request',
    });
    expect(intent.classify('Tạo kỳ lương tháng 12 năm 2026')).toEqual({
      kind: 'write',
      tool: 'payroll.create_period',
    });
    expect(intent.classify('Tính lương kỳ tháng 12')).toEqual({
      kind: 'write',
      tool: 'payroll.compute_run',
    });
  });

  it('routes a create-employee question to employees.create', () => {
    expect(
      intent.classify('Thêm nhân viên mới mã NV001 tên Nguyễn Văn A'),
    ).toEqual({
      kind: 'write',
      tool: 'employees.create',
    });
    expect(intent.classify('Tạo nhân viên mã NV002 tên Trần Thị B')).toEqual({
      kind: 'write',
      tool: 'employees.create',
    });
    expect(intent.classify('Add employee NV003 John Doe')).toEqual({
      kind: 'write',
      tool: 'employees.create',
    });
  });

  it('still routes employee contact updates to employees.update', () => {
    expect(intent.classify('Sửa thông tin liên hệ của nhân viên NV-1')).toEqual(
      {
        kind: 'write',
        tool: 'employees.update',
      },
    );
    expect(intent.classify('Cập nhật email của nhân viên NV-1')).toEqual({
      kind: 'write',
      tool: 'employees.update',
    });
  });

  it('does not route a bare delete sentence to the planner', () => {
    expect(intent.classify('Xóa vật tư VT-1')).toEqual({ kind: 'unclear' });
    expect(intent.classify('Xóa nhân viên NV-1')).toEqual({ kind: 'unclear' });
  });

  it('routes read questions to read-only ask', () => {
    expect(intent.classify('Vật tư VT-1 còn bao nhiêu?')).toEqual({
      kind: 'read',
    });
  });
});
