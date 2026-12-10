/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import styles from "./LichCa.module.css";
import {
  WEEKDAY_LABELS,
  isoWeekday,
  type ScheduleView,
} from "@/lib/attendance/schedule/model";

const PLACEHOLDER_ROWS = [0, 1, 2, 3];

export default function ScheduleSkeleton({
  days,
  view,
}: {
  days: string[];
  view: ScheduleView;
}) {
  const listView = view === "danh-sach";
  const headers = listView
    ? ["Nhân viên", "Ngày", "Ca", "Giờ", "Trạng thái"]
    : [
        "Nhân viên",
        ...days.map(
          (day) =>
            `${WEEKDAY_LABELS[isoWeekday(day) - 1]} ${Number(day.slice(8, 10))}/${Number(day.slice(5, 7))}`,
        ),
      ];

  return (
    <div role="status" aria-label="Đang tải lịch ca">
      <div className={listView ? styles.tableWrap : styles.gridWrap} aria-hidden="true">
        <table className={listView ? styles.table : styles.grid}>
          <thead>
            <tr>
              {headers.map((header, index) => (
                <th
                  key={`${header}-${index}`}
                  scope="col"
                  className={!listView && index === 0 ? styles.nameCol : undefined}
                >
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {PLACEHOLDER_ROWS.map((row) => (
              <tr key={row}>
                {headers.map((_, column) => (
                  <td
                    key={column}
                    className={!listView && column === 0 ? styles.nameCol : styles.skeletonCell}
                  >
                    {(column === 0 || listView || (row + column) % 3 === 0) && (
                      <span
                        className={`${styles.skeletonLine} ${column === 0 ? styles.skeletonName : ""}`}
                      />
                    )}
                    {column === 0 && <span className={`${styles.skeletonLine} ${styles.skeletonCode}`} />}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
