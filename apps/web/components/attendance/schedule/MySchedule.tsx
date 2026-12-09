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
  monthRangeOf,
  shiftStatusLabel,
  shiftTimeLabel,
  weekRangeOf,
} from "@/lib/attendance/schedule/model";
import type { DailyShift } from "@/lib/attendance/schedule/types";

type Mode = "tuan" | "thang";

/** Lịch của tôi: chỉ dữ liệu của chính người đăng nhập; điện thoại mặc định xem tuần. */
export default function MySchedule({
  appId,
  today,
}: {
  appId: string;
  today: string;
}) {
  const [mode, setMode] = useState<Mode>("thang");
  const [anchor, setAnchor] = useState(today);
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

  const range =
    mode === "tuan" ? weekRangeOf(anchor) : monthRangeOf(anchor.slice(0, 7));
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

  return (
    <section className={styles.card} aria-labelledby="lich-cua-toi-title">
      <h2 id="lich-cua-toi-title">Lịch của tôi</h2>
      <div className={styles.toolbar}>
        <div className={styles.viewSwitch} role="group" aria-label="Kiểu xem">
          {(["tuan", "thang"] as const).map((value) => (
            <a
              key={value}
              href="#"
              aria-current={mode === value ? "page" : undefined}
              onClick={(event) => {
                event.preventDefault();
                setMode(value);
              }}
            >
              {value === "tuan" ? "Tuần" : "Tháng"}
            </a>
          ))}
        </div>
        <button
          type="button"
          className="button secondary"
          onClick={() => shift(-1)}
        >
          ← Trước
        </button>
        <span>
          {range.fromDate} → {range.toDate}
        </span>
        <button
          type="button"
          className="button secondary"
          onClick={() => shift(1)}
        >
          Sau →
        </button>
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
      {sorted.length > 0 && (
        <ul className={styles.myList}>
          {sorted.map((item) => (
            <li key={item.id} className={styles.myItem}>
              <span>
                <strong>
                  {WEEKDAY_LABELS[isoWeekday(item.localStartDate) - 1]}{" "}
                  {item.localStartDate}
                </strong>
                <span className={styles.mark}>{item.templateName ?? "Ca"}</span>
              </span>
              <span>
                {shiftTimeLabel(item)}
                <span className={styles.mark}>{shiftStatusLabel(item)}</span>
                {(item.relatedRequests ?? []).map((request) => (
                  <span className={styles.mark} key={request.id}>
                    <Link href={`/app/${appId}/cham-cong/requests`}>
                      Đơn {request.type} · {request.status}
                    </Link>
                  </span>
                ))}
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className={styles.hint}>
        Chấm công tại{" "}
        <Link href={`/app/${appId}/cham-cong/events`}>Bảng chấm công</Link>; xin
        nghỉ hoặc điều chỉnh tại{" "}
        <Link href={`/app/${appId}/cham-cong/requests`}>Đơn chấm công</Link>.
      </p>
    </section>
  );
}
