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

"use client";

import { useRef, type KeyboardEvent } from "react";
import styles from "./LichCa.module.css";
import {
  WEEKDAY_LABELS,
  isOvernight,
  isoWeekday,
  localTimeOf,
  shiftStatusLabel,
  type GridRow,
} from "@/lib/attendance/schedule/model";
import type { DailyShift } from "@/lib/attendance/schedule/types";

export interface ScheduleGridProps {
  rows: GridRow[];
  days: string[];
  caption: string;
  onOpen: (shift: DailyShift, trigger: HTMLElement) => void;
}

function dayHeader(day: string): string {
  return `${WEEKDAY_LABELS[isoWeekday(day) - 1]} ${Number(day.slice(8, 10))}/${Number(day.slice(5, 7))}`;
}

/**
 * Lưới hàng = nhân viên, cột = ngày (dùng cho tháng và tuần).
 * Bàn phím: mũi tên di chuyển giữa các ô, Enter/Space mở ca đầu tiên của ô.
 */
export default function ScheduleGrid({ rows, days, caption, onOpen }: ScheduleGridProps) {
  const tableRef = useRef<HTMLTableElement | null>(null);

  function focusCell(row: number, col: number) {
    const target = tableRef.current?.querySelector<HTMLElement>(
      `[data-cell="${row}:${col}"]`,
    );
    target?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLTableCellElement>, row: number, col: number, shifts: DailyShift[]) {
    const moves: Record<string, [number, number]> = {
      ArrowRight: [0, 1],
      ArrowLeft: [0, -1],
      ArrowDown: [1, 0],
      ArrowUp: [-1, 0],
    };
    const move = moves[event.key];
    if (move) {
      event.preventDefault();
      const nextRow = Math.min(rows.length - 1, Math.max(0, row + move[0]));
      const nextCol = Math.min(days.length - 1, Math.max(0, col + move[1]));
      focusCell(nextRow, nextCol);
      return;
    }
    if ((event.key === "Enter" || event.key === " ") && shifts[0]) {
      event.preventDefault();
      onOpen(shifts[0], event.currentTarget);
    }
  }

  if (rows.length === 0) {
    return <p className={styles.notice}>Chưa có nhân viên hoặc ca nào trong khoảng này.</p>;
  }

  return (
    <div className={styles.gridWrap}>
      <table ref={tableRef} className={styles.grid} role="grid" aria-label={caption}>
        <thead>
          <tr>
            <th scope="col" className={styles.nameCol}>Nhân viên</th>
            {days.map((day) => (
              <th
                key={day}
                scope="col"
                className={isoWeekday(day) >= 6 ? styles.weekend : undefined}
              >
                {dayHeader(day)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={`${row.employee.employeeRef.sourceAppId}:${row.employee.employeeRef.employeeId}`}>
              <th scope="row" className={styles.nameCol}>
                {row.employee.fullName}
                <span className={styles.mark}>{row.employee.employeeCode}</span>
              </th>
              {row.cells.map((cell, colIndex) => {
                const label = cell.shifts.length
                  ? cell.shifts
                      .map((shift) => `${shift.templateName ?? "Ca"} ${localTimeOf(shift.startsAt)}–${localTimeOf(shift.endsAt)}${isOvernight(shift) ? " sang ngày sau" : ""}, ${shiftStatusLabel(shift)}`)
                      .join("; ")
                  : cell.mark
                    ? cell.mark.label
                    : "Ngày trống";
                return (
                  <td
                    key={cell.date}
                    role="gridcell"
                    tabIndex={rowIndex === 0 && colIndex === 0 ? 0 : -1}
                    data-cell={`${rowIndex}:${colIndex}`}
                    aria-label={`${row.employee.fullName}, ${cell.date}: ${label}`}
                    className={`${styles.cell} ${cell.shifts.length ? "" : styles.cellEmpty}`}
                    onKeyDown={(event) => onKeyDown(event, rowIndex, colIndex, cell.shifts)}
                    onClick={(event) => {
                      if (cell.shifts[0]) onOpen(cell.shifts[0], event.currentTarget);
                    }}
                  >
                    {cell.mark && <span className={styles.mark}>{cell.mark.label}</span>}
                    {cell.shifts.length === 0 && !cell.mark && <span aria-hidden="true">·</span>}
                    {cell.shifts.map((shift) => (
                      <button
                        key={shift.id}
                        type="button"
                        tabIndex={-1}
                        className={`${styles.pill} ${shift.flags?.conflict ? styles.pillConflict : ""} ${shift.status === "cancelled" ? styles.pillCancelled : ""}`}
                        onClick={(event) => {
                          event.stopPropagation();
                          onOpen(shift, event.currentTarget);
                        }}
                      >
                        <span className={styles.pillName}>{shift.templateName ?? "Ca"}</span>
                        <span>
                          {localTimeOf(shift.startsAt)}–{localTimeOf(shift.endsAt)}
                          {isOvernight(shift) ? " +1 ngày" : ""}
                        </span>
                        {(shift.flags?.conflict || shift.status === "cancelled" || shift.flags?.periodLocked) && (
                          <span className={styles.pillFlag}>
                            <svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                              <path d="M12 3 2 21h20L12 3zM12 10v5M12 18v.5" />
                            </svg>{" "}
                            {shiftStatusLabel(shift)}
                          </span>
                        )}
                      </button>
                    ))}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
