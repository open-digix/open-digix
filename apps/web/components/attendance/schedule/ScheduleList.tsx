/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

"use client";

import styles from "./LichCa.module.css";
import {
  filterShiftList,
  shiftStatusLabel,
  shiftTimeLabel,
  type ListFilter,
} from "@/lib/attendance/schedule/model";
import type { DailyShift, ScheduleEmployee } from "@/lib/attendance/schedule/types";

export interface ScheduleListProps {
  shifts: DailyShift[];
  employees: ScheduleEmployee[];
  filter: Required<Pick<ListFilter, "q" | "status" | "page">>;
  onFilterChange: (next: Partial<ScheduleListProps["filter"]>) => void;
  onOpen: (shift: DailyShift, trigger: HTMLElement) => void;
}

/** Danh sách: mỗi dòng một ca / một người / một ngày; lọc, tìm, phân trang. */
export default function ScheduleList({ shifts, employees, filter, onFilterChange, onOpen }: ScheduleListProps) {
  const { rows, total, pages } = filterShiftList(shifts, employees, filter);
  const page = Math.min(filter.page, pages);
  return (
    <div className={styles.card}>
      <div className={styles.toolbar}>
        <label>
          Tìm
          <input
            type="search"
            placeholder="Tên, mã nhân viên hoặc mẫu ca"
            value={filter.q}
            onChange={(event) => onFilterChange({ q: event.target.value, page: 1 })}
          />
        </label>
        <label>
          Trạng thái
          <select
            value={filter.status}
            onChange={(event) =>
              onFilterChange({ status: event.target.value as ScheduleListProps["filter"]["status"], page: 1 })
            }
          >
            <option value="all">Tất cả</option>
            <option value="active">Đang hiệu lực</option>
            <option value="cancelled">Đã hủy</option>
          </select>
        </label>
      </div>
      {total === 0 ? (
        <p className={styles.notice}>Không có ca phù hợp bộ lọc.</p>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Ngày</th><th>Nhân viên</th><th>Mẫu ca</th><th>Giờ</th><th>Trạng thái</th><th><span className={styles.mark}>Thao tác</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ shift, employee }) => (
                <tr key={shift.id}>
                  <td>{shift.localStartDate}</td>
                  <td>{employee ? `${employee.fullName} · ${employee.employeeCode}` : "—"}</td>
                  <td>{shift.templateName ?? "—"}</td>
                  <td>{shiftTimeLabel(shift)}</td>
                  <td>{shiftStatusLabel(shift)}</td>
                  <td>
                    <button
                      type="button"
                      className="button secondary"
                      onClick={(event) => onOpen(shift, event.currentTarget)}
                    >
                      Chi tiết
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <nav className={styles.pager} aria-label="Phân trang">
        <button
          type="button"
          className="button secondary"
          disabled={page <= 1}
          onClick={() => onFilterChange({ page: page - 1 })}
        >
          Trước
        </button>
        <span>
          Trang {page}/{pages} · {total} ca
        </span>
        <button
          type="button"
          className="button secondary"
          disabled={page >= pages}
          onClick={() => onFilterChange({ page: page + 1 })}
        >
          Sau
        </button>
      </nav>
    </div>
  );
}
