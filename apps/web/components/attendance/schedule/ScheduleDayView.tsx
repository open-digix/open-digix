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
