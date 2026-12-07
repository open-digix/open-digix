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

import { BadRequestException } from '@nestjs/common';
import ExcelJS from 'exceljs';
import {
  parseCreateEmployeeBody,
  type CreateEmployeeBody,
} from './employees.input';

export interface ImportPreviewRow {
  rowNumber: number;
  raw: Record<string, string>;
  normalized: CreateEmployeeBody | null;
  status: 'valid' | 'error' | 'duplicate';
  issues: string[];
}

const aliases: Record<string, string[]> = {
  employeeCode: [
    'employeeCode',
    'employee_code',
    'mã nhân viên',
    'ma nhan vien',
  ],
  fullName: [
    'fullName',
    'full_name',
    'họ và tên',
    'ho va ten',
    'tên nhân viên',
  ],
  workEmail: ['workEmail', 'work_email', 'email', 'email công việc'],
  workPhone: ['workPhone', 'work_phone', 'số điện thoại', 'so dien thoai'],
  departmentRef: ['departmentRef', 'department_ref', 'phòng ban', 'phong ban'],
  positionRef: ['positionRef', 'position_ref', 'chức vụ', 'chuc vu'],
  employmentStatus: ['employmentStatus', 'employment_status', 'trạng thái'],
  effectiveFrom: [
    'effectiveFrom',
    'effective_from',
    'hiệu lực từ',
    'ngày bắt đầu',
  ],
  effectiveTo: ['effectiveTo', 'effective_to', 'hiệu lực đến', 'ngày kết thúc'],
};

function invalid(message: string): never {
  throw new BadRequestException({
    error: { code: 'EMPLOYEE_IMPORT_INVALID_FILE', message },
  });
}

function parseCsv(source: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (char === '"') {
      if (quoted && source[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (quoted || cell === '') quoted = !quoted;
      else invalid('Tệp CSV có dấu nháy không hợp lệ.');
    } else if (char === ',' && !quoted) {
      row.push(cell);
      cell = '';
    } else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && source[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += char;
  }
  if (quoted) invalid('Tệp CSV có dấu nháy chưa đóng.');
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function dateValue(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return `${trimmed}T00:00:00.000Z`;
  return trimmed;
}

export async function parseEmployeeImport(
  buffer: Buffer,
  name: string,
): Promise<{
  mapping: Record<string, string>;
  rows: ImportPreviewRow[];
}> {
  const extension = name.toLowerCase().split('.').pop();
  let cells: string[][];
  if (extension === 'csv') {
    cells = parseCsv(buffer.toString('utf8').replace(/^\uFEFF/, ''));
  } else if (extension === 'xlsx') {
    const workbook = new ExcelJS.Workbook();
    try {
      await workbook.xlsx.load(
        buffer as unknown as Parameters<typeof workbook.xlsx.load>[0],
      );
    } catch {
      invalid('Không thể đọc tệp Excel.');
    }
    const sheet = workbook.worksheets[0];
    if (!sheet) invalid('Tệp Excel không có trang tính.');
    cells = [];
    sheet.eachRow({ includeEmpty: false }, (row) => {
      cells.push(
        Array.from(
          { length: row.cellCount },
          (_, index) => row.getCell(index + 1).text,
        ),
      );
    });
  } else invalid('Chỉ hỗ trợ tệp CSV hoặc XLSX.');
  if (cells.length < 2)
    invalid('Tệp cần có hàng tiêu đề và ít nhất một nhân viên.');
  if (cells.length > 1001)
    invalid('Mỗi lần chỉ được nhập tối đa 1.000 nhân viên.');
  const headers = cells[0].map((value) => value.trim());
  if (
    headers.some((value) =>
      /^(accountMembershipId|approverMembershipId|account_membership_id|approver_membership_id)$/i.test(
        value,
      ),
    )
  )
    invalid(
      'Không thể nhập tài khoản hoặc người duyệt từ tệp. Hãy dùng luồng quản lý riêng.',
    );
  const mapping: Record<string, string> = {};
  for (const [field, names] of Object.entries(aliases)) {
    const matching = headers.filter((header) =>
      names.some((name) => name.toLowerCase() === header.toLowerCase()),
    );
    if (matching.length > 1) invalid(`Có nhiều cột khớp với ${field}.`);
    if (matching[0]) mapping[field] = matching[0];
  }
  if (!mapping.employeeCode || !mapping.fullName || !mapping.effectiveFrom)
    invalid('Thiếu cột mã nhân viên, họ và tên hoặc hiệu lực từ.');
  const rows: ImportPreviewRow[] = [];
  for (let index = 1; index < cells.length; index++) {
    if (cells[index].every((cell) => !cell?.trim())) continue;
    const raw = Object.fromEntries(
      headers.map((header, column) => [header, cells[index][column] ?? '']),
    );
    const value = (field: string) => raw[mapping[field]]?.trim() || '';
    const input = {
      employeeCode: value('employeeCode'),
      fullName: value('fullName'),
      workEmail: value('workEmail') || null,
      workPhone: value('workPhone') || null,
      departmentRef: value('departmentRef') || null,
      positionRef: value('positionRef') || null,
      employmentStatus: value('employmentStatus') || 'active',
      effectiveFrom: dateValue(value('effectiveFrom')),
      effectiveTo: dateValue(value('effectiveTo')) || null,
    };
    try {
      rows.push({
        rowNumber: index + 1,
        raw,
        normalized: parseCreateEmployeeBody(input),
        status: 'valid',
        issues: [],
      });
    } catch {
      rows.push({
        rowNumber: index + 1,
        raw,
        normalized: null,
        status: 'error',
        issues: ['Dữ liệu bắt buộc hoặc định dạng không hợp lệ.'],
      });
    }
  }
  return { mapping, rows };
}
