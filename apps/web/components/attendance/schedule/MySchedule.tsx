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

import Link from "next/link";
import { useEffect, useState } from "react";
import styles from "./LichCa.module.css";
import { listMySchedule } from "@/lib/attendance/schedule/actions";
import {
  WEEKDAY_LABELS,
  addDays,
  isoWeekday,
  monthCalendarWeeks,
  monthRangeOf,
  shiftStatusLabel,
  shiftTimeLabel,
  weekRangeOf,
} from "@/lib/attendance/schedule/model";
import {
  attendanceRequestStatusLabel,
  attendanceRequestTypeLabel,
} from "@/lib/attendance/display";
import type { DailyShift } from "@/lib/attendance/schedule/types";

type Mode = "tuan" | "thang";

function dayLabel(day: string): string {
  const [, month, date] = day.split("-");
  return `${WEEKDAY_LABELS[isoWeekday(day) - 1]} ${date}/${month}`;
}

function MyShiftItem({ appId, item }: { appId: string; item: DailyShift }) {
  return (
    <li className={styles.myItem}>
      <span>
        <strong>{dayLabel(item.localStartDate)}</strong>
        <span className={styles.mark}>{item.templateName ?? "Ca"}</span>
      </span>
      <span>
        {shiftTimeLabel(item)}
        <span className={styles.mark}>{shiftStatusLabel(item)}</span>
        {(item.relatedRequests ?? []).map((request) => (
          <span className={styles.mark} key={request.id}>
            <Link href={`/app/${appId}/cham-cong/requests`}>
              {attendanceRequestTypeLabel(request.type)} ·{" "}
              {attendanceRequestStatusLabel(request.status)}
            </Link>
          </span>
        ))}
      </span>
    </li>
  );
}

/**
 * Lịch của tôi: chỉ dữ liệu của chính người đăng nhập.
 * Máy tính mặc định xem lịch tháng dạng ô (T2–CN); điện thoại mặc định xem tuần dạng danh sách.
 */
export default function MySchedule({
  appId,
  today,
}: {
  appId: string;
  today: string;
}) {
  const [mode, setMode] = useState<Mode>("thang");
  const [anchor, setAnchor] = useState(today);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<{
    key: string;
    items: DailyShift[];
    error: string | null;
  } | null>(null);

  useEffect(() => {
    // Điện thoại mặc định xem tuần; chỉ biết sau khi chạy trên trình duyệt.
    if (
      typeof window !== "undefined" &&
      window.matchMedia?.("(max-width: 640px)").matches
    ) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setMode("tuan");
    }
  }, []);

  const month = anchor.slice(0, 7);
  const range = mode === "tuan" ? weekRangeOf(anchor) : monthRangeOf(month);
  const requestKey = `${appId}|${range.fromDate}|${range.toDate}`;
  const current = loaded?.key === requestKey ? loaded : null;
  const items = current ? current.items : null;
  const error = current?.error ?? null;

  useEffect(() => {
    let active = true;
    void listMySchedule(appId, range.fromDate, range.toDate).then((result) => {
      if (!active) return;
      setLoaded(
        result.ok
          ? { key: requestKey, items: result.data.items, error: null }
          : { key: requestKey, items: [], error: result.message },
      );
    });
    return () => {
      active = false;
    };
  }, [appId, range.fromDate, range.toDate, requestKey]);

  function shift(direction: -1 | 1) {
    setSelectedDay(null);
    if (mode === "tuan") setAnchor(addDays(anchor, direction * 7));
    else {
      const [y, m] = anchor.split("-").map(Number);
      const next = new Date(Date.UTC(y, m - 1 + direction, 1))
        .toISOString()
        .slice(0, 10);
      setAnchor(next);
    }
  }

  const sorted = (items ?? [])
    .slice()
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const byDay = new Map<string, DailyShift[]>();
  for (const item of sorted) {
    const list = byDay.get(item.localStartDate) ?? [];
    list.push(item);
    byDay.set(item.localStartDate, list);
  }
  const selectedShifts = selectedDay ? (byDay.get(selectedDay) ?? []) : [];
  const [year, monthNumber] = month.split("-");

  return (
    <section className={styles.card} aria-labelledby="lich-cua-toi-title">
      <h2 id="lich-cua-toi-title">Lịch của tôi</h2>
      <div className={`${styles.toolbar} ${styles.myToolbar}`}>
        <div className={styles.viewSwitch} role="group" aria-label="Kiểu xem">
          {(["tuan", "thang"] as const).map((value) => (
            <a
              key={value}
              href="#"
              aria-current={mode === value ? "page" : undefined}
              onClick={(event) => {
                event.preventDefault();
                setSelectedDay(null);
                setMode(value);
              }}
            >
              {value === "tuan" ? "Tuần" : "Tháng"}
            </a>
          ))}
        </div>
        <div className={styles.periodNav} role="group" aria-label="Điều hướng lịch">
          <button
            type="button"
            className="button secondary"
            onClick={() => shift(-1)}
          >
            ← Trước
          </button>
          <span className={styles.periodLabel} aria-live="polite">
            {mode === "thang" ? (
              <>
                <span className={styles.periodFull}>Tháng {Number(monthNumber)} năm {year}</span>
                <span className={styles.periodShort}>{Number(monthNumber)}/{year}</span>
              </>
            ) : (
              `${dayLabel(range.fromDate)} → ${dayLabel(range.toDate)}`
            )}
          </span>
          <button
            type="button"
            className="button secondary"
            onClick={() => shift(1)}
          >
            Sau →
          </button>
        </div>
        {anchor.slice(0, 7) !== today.slice(0, 7) || mode === "tuan" ? (
          <button
            type="button"
            className="button secondary"
            onClick={() => {
              setSelectedDay(null);
              setAnchor(today);
            }}
          >
            Hôm nay
          </button>
        ) : null}
      </div>
      {error && (
        <p role="alert" className={`${styles.notice} ${styles.error}`}>
          {error}
        </p>
      )}
      {items === null && <p className={styles.hint}>Đang tải lịch…</p>}
      {items !== null && !error && sorted.length === 0 && (
        <p className={styles.notice}>Bạn chưa có ca nào trong khoảng này.</p>
      )}

      {mode === "thang" && items !== null && !error && (
        <div className={styles.tableWrap}>
          <table className={styles.calendar} aria-label={`Lịch tháng ${Number(monthNumber)}/${year}`}>
            <thead>
              <tr>
                {WEEKDAY_LABELS.map((label, index) => (
                  <th key={label} scope="col" className={index >= 5 ? styles.weekend : undefined}>
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {monthCalendarWeeks(month).map((week) => (
                <tr key={week[0]}>
                  {week.map((day) => {
                    const inMonth = day.startsWith(month);
                    const shifts = inMonth ? (byDay.get(day) ?? []) : [];
                    const hasRequest = shifts.some(
                      (item) => (item.relatedRequests ?? []).length > 0,
                    );
                    const label = `${dayLabel(day)}: ${
                      shifts.length
                        ? shifts.map((item) => shiftTimeLabel(item)).join(", ")
                        : "không có ca"
                    }`;
                    return (
                      <td
                        key={day}
                        className={`${styles.calendarCell} ${inMonth ? "" : styles.calendarOut} ${
                          day === today ? styles.calendarToday : ""
                        }`}
                      >
                        {inMonth && (
                          <button
                            type="button"
                            className={styles.calendarDay}
                            aria-label={label}
                            aria-current={day === today ? "date" : undefined}
                            aria-pressed={selectedDay === day}
                            onClick={() => setSelectedDay(selectedDay === day ? null : day)}
                          >
                            <span className={styles.calendarDate}>{Number(day.slice(8))}</span>
                            {shifts.map((item) => (
                              <span
                                key={item.id}
                                className={`${styles.pill} ${
                                  item.status === "cancelled" ? styles.pillCancelled : ""
                                }`}
                              >
                                {shiftTimeLabel(item)}
                              </span>
                            ))}
                            {hasRequest && <span className={styles.mark}>Có đơn</span>}
                          </button>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {mode === "thang" && selectedDay && (
        <div className={styles.notice} role="region" aria-label={`Ca ngày ${dayLabel(selectedDay)}`}>
          {selectedShifts.length === 0 ? (
            <p>{dayLabel(selectedDay)}: không có ca.</p>
          ) : (
            <ul className={styles.myList}>
              {selectedShifts.map((item) => (
                <MyShiftItem key={item.id} appId={appId} item={item} />
              ))}
            </ul>
          )}
        </div>
      )}

      {mode === "tuan" && sorted.length > 0 && (
        <ul className={styles.myList}>
          {sorted.map((item) => (
            <MyShiftItem key={item.id} appId={appId} item={item} />
          ))}
        </ul>
      )}
      <div className={styles.myNextSteps}>
        <p className={styles.hint}>Chấm công, xin nghỉ hoặc điều chỉnh công tại các trang sau:</p>
        <div className={styles.myNextLinks}>
          <Link className={styles.myNextLink} href={`/app/${appId}/cham-cong/events`}>
            Xem bảng chấm công →
          </Link>
          <Link className={styles.myNextLink} href={`/app/${appId}/cham-cong/requests`}>
            Xem đơn chấm công →
          </Link>
        </div>
      </div>
    </section>
  );
}
