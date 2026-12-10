/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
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
