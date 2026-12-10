/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

"use client";

import styles from "./LichCa.module.css";
import { dayBar, shiftStatusLabel, shiftTimeLabel, type GridRow } from "@/lib/attendance/schedule/model";
import type { DailyShift } from "@/lib/attendance/schedule/types";

/** Xem theo ngày: mỗi nhân viên một thanh giờ; ca qua đêm giữ một ID, ghi "+1 ngày". */
export default function ScheduleDayView({
  rows,
  day,
  onOpen,
}: {
  rows: GridRow[];
  day: string;
  onOpen: (shift: DailyShift, trigger: HTMLElement) => void;
}) {
  const withShifts = rows.filter((row) => row.cells.some((cell) => cell.shifts.length));
  if (withShifts.length === 0) {
    return <p className={styles.notice}>Ngày {day} chưa có ca nào.</p>;
  }
  return (
    <ul className={styles.dayList} aria-label={`Ca trong ngày ${day}`}>
      {withShifts.map((row) => (
        <li key={`${row.employee.employeeRef.sourceAppId}:${row.employee.employeeRef.employeeId}`} className={styles.dayRow}>
          <span>
            {row.employee.fullName}
            <span className={styles.mark}>{row.employee.employeeCode}</span>
          </span>
          <div className={styles.dayTrack}>
            {row.cells.flatMap((cell) => cell.shifts).map((shift) => {
              const bar = dayBar(shift);
              return (
                <button
                  key={shift.id}
                  type="button"
                  className={styles.dayBar}
                  style={{ left: `${bar.left}%`, width: `${bar.width}%` }}
                  aria-label={`${shift.templateName ?? "Ca"} ${shiftTimeLabel(shift)}, ${shiftStatusLabel(shift)}`}
                  title={`${shiftTimeLabel(shift)} · ${shiftStatusLabel(shift)}`}
                  onClick={(event) => onOpen(shift, event.currentTarget)}
                >
                  {shiftTimeLabel(shift)}
                </button>
              );
            })}
          </div>
        </li>
      ))}
    </ul>
  );
}
