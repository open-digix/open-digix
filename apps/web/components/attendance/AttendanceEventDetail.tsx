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

import { useState } from "react";
import { getAttendanceEventDetail } from "@/lib/attendance/actions";
import type { Event, EventDetail } from "@/lib/attendance/types";
import { attendanceDateTimeLabel, attendanceTimeRangeLabel } from "@/lib/attendance/display";

export default function AttendanceEventDetail({
  appId, event, scope,
}: {
  appId: string;
  event: Event;
  scope: "all" | "me";
}) {
  const [detail, setDetail] = useState<EventDetail | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function open() {
    if (detail || loading) return;
    setLoading(true);
    const result = await getAttendanceEventDetail(appId, event.id, scope);
    setDetail(result.ok ? result.data : null);
    setError(result.ok ? "" : result.message);
    setLoading(false);
  }

  return (
    <details onToggle={(item) => { if (item.currentTarget.open) void open(); }}>
      <summary>Xem ca liên quan</summary>
      {loading && <p role="status">Đang mở sự kiện…</p>}
      {error && <p role="alert">{error}</p>}
      {detail && (
        <div>
          <p>Thời điểm chấm: {attendanceDateTimeLabel(detail.eventAt)}</p>
          <p>Hệ thống nhận: {attendanceDateTimeLabel(detail.receivedAt)}</p>
          {detail.relatedShifts.length ? (
            <ul>{detail.relatedShifts.map((shift) => (
              <li key={shift.id}>{attendanceTimeRangeLabel(shift.startsAt, shift.endsAt)}</li>
            ))}</ul>
          ) : <p>Sự kiện ngoài ca đã phân.</p>}
        </div>
      )}
    </details>
  );
}
