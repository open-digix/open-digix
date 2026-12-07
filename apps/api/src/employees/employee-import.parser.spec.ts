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

import ExcelJS from 'exceljs';
import { parseEmployeeImport } from './employee-import.parser';

describe('parseEmployeeImport', () => {
  it('maps Vietnamese CSV columns, quoted values and invalid rows without account fields', async () => {
    const csv =
      'Mã nhân viên,Họ và tên,Email,Hiệu lực từ\nNV01,"Nguyễn, An",an@example.com,2026-01-01\n,Thiếu mã,,2026-01-01';
    const result = await parseEmployeeImport(Buffer.from(csv), 'nhan-vien.csv');
    expect(result.mapping).toMatchObject({
      employeeCode: 'Mã nhân viên',
      fullName: 'Họ và tên',
    });
    expect(result.rows[0].normalized).toMatchObject({
      employeeCode: 'NV01',
      fullName: 'Nguyễn, An',
      workEmail: 'an@example.com',
      approverMembershipId: null,
    });
    expect(result.rows[1].status).toBe('error');
  });

  it('reads the first Excel sheet', async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Nhân viên');
    sheet.addRow(['employeeCode', 'fullName', 'effectiveFrom']);
    sheet.addRow(['NV02', 'Bình', '2026-01-01']);
    const binary = await workbook.xlsx.writeBuffer();
    const result = await parseEmployeeImport(
      Buffer.from(binary),
      'nhan-vien.xlsx',
    );
    expect(result.rows[0].normalized?.employeeCode).toBe('NV02');
  });

  it('rejects unsupported files before storage', async () => {
    await expect(
      parseEmployeeImport(Buffer.from('abc'), 'staff.exe'),
    ).rejects.toMatchObject({ status: 400 });
  });
});
