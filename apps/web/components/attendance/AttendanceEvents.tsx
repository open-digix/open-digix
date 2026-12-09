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

import { useEffect, useRef, useState } from "react";
import { createAttendanceRequest, decideAttendanceRequest, recordAttendance } from "@/lib/attendance/actions";
import type { Event, Request } from "@/lib/attendance/types";
import type { AttendanceView } from "@/lib/app-runtime/attendance-pages";
import { attendanceDateInput } from "./date-input";
import {
  attendanceDateTimeLabel,
  attendanceRequestStatusLabel,
  attendanceRequestTypeLabel,
} from "@/lib/attendance/display";
import styles from "./AttendanceWorkspace.module.css";

interface Props {
  appId: string;
  view?: AttendanceView;
  events: Event[];
  requests: Request[];
  canReadEvents: boolean;
  canReadRequests: boolean;
  myEmployee?: { sourceAppId: string; employeeId: string };
  refresh: () => Promise<void>;
}

export default function AttendanceEvents({
  appId, view, events, requests, canReadEvents, canReadRequests, myEmployee, refresh,
}: Props) {
  const [requestType, setRequestType] = useState<"correction" | "leave" | "overtime">("correction");
  const [requestReason, setRequestReason] = useState("");
  const [requestFrom, setRequestFrom] = useState("");
  const [requestTo, setRequestTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const pendingPunch = useRef<{ kind: "in" | "out"; eventAt: string; key: string } | null>(null);

  useEffect(() => {
    pendingPunch.current = null;
  }, [appId, myEmployee?.sourceAppId, myEmployee?.employeeId]);

  async function mutate(action: () => Promise<{ ok: boolean; message?: string }>, success: string) {
    if (busy) return;
    setBusy(true);
    try {
      const result = await action();
      if (result.ok) {
        await refresh();
        setMessage(success);
      } else {
        setMessage(result.message ?? "Không thể xử lý đơn.");
      }
    } catch {
      setMessage("Dữ liệu ngày giờ không hợp lệ. Vui lòng kiểm tra và thử lại.");
    } finally {
      setBusy(false);
    }
  }

  async function punch(kind: "in" | "out") {
    if (busy || !myEmployee) return;
    if (!pendingPunch.current || pendingPunch.current.kind !== kind) {
      pendingPunch.current = {
        kind, eventAt: new Date().toISOString(), key: crypto.randomUUID(),
      };
    }
    const pending = pendingPunch.current;
    setBusy(true);
    try {
      const result = await recordAttendance(appId, {
        employee: myEmployee,
        kind: pending.kind,
        eventAt: pending.eventAt,
        idempotencyKey: pending.key,
      });
      if (result.ok) {
        pendingPunch.current = null;
        await refresh();
        setMessage(kind === "in" ? "Đã ghi nhận giờ vào." : "Đã ghi nhận giờ ra.");
      } else {
        setMessage(result.message);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={styles.card}>
      <h2>{view === "requests" ? "Đơn chấm công" : "Sự kiện chấm công"}</h2>
      {view !== "requests" && (canReadEvents
        ? <p>{events.length} sự kiện được phép xem. Thiếu sự kiện không tự coi là vắng mặt.</p>
        : <p role="alert">Bạn không có quyền xem sự kiện chấm công.</p>)}
      {view !== "events" && (canReadRequests
        ? <p>{requests.length} đơn được phép xem.</p>
        : <p role="alert">Bạn không có quyền xem đơn chấm công.</p>)}
      {myEmployee ? (
        <>
          {view !== "requests" && (
            <div>
              <button type="button" disabled={busy} onClick={() => void punch("in")}>Chấm vào</button>{" "}
              <button type="button" disabled={busy} onClick={() => void punch("out")}>Chấm ra</button>
            </div>
          )}
          {view !== "events" && (
            <details>
              <summary>Tạo đơn</summary>
              <form onSubmit={(event) => {
                event.preventDefault();
                void mutate(() => createAttendanceRequest(appId, {
                  employee: myEmployee,
                  type: requestType,
                  startsAt: attendanceDateInput(requestFrom),
                  endsAt: attendanceDateInput(requestTo),
                  reason: requestReason,
                }), "Đã tạo đơn nháp.");
              }}>
                <label>Loại
                  <select value={requestType} onChange={(event) => setRequestType(event.target.value as typeof requestType)}>
                    <option value="correction">Cập nhật công</option>
                    <option value="leave">Nghỉ</option>
                    <option value="overtime">Làm thêm</option>
                  </select>
                </label>
                <label>Bắt đầu (giờ Việt Nam, UTC+07)
                  <input required type="datetime-local" value={requestFrom} onChange={(event) => setRequestFrom(event.target.value)} />
                </label>
                <label>Kết thúc (giờ Việt Nam, UTC+07)
                  <input required type="datetime-local" value={requestTo} onChange={(event) => setRequestTo(event.target.value)} />
                </label>
                <label>Lý do
                  <input required value={requestReason} onChange={(event) => setRequestReason(event.target.value)} />
                </label>
                <button disabled={busy}>Tạo đơn nháp</button>
              </form>
            </details>
          )}
        </>
      ) : (
        <p>Chưa có hồ sơ nhân viên được liên kết với tài khoản này.</p>
      )}
      {view !== "events" && canReadRequests && (
        <ul>
          {requests.map((request) => (
            <li key={request.id}>
              {attendanceRequestTypeLabel(request.type)} · {attendanceRequestStatusLabel(request.status)} · {attendanceDateTimeLabel(request.startsAt)}
              {request.status === "draft" && (
                <button disabled={busy} onClick={() => void mutate(
                  () => decideAttendanceRequest(appId, request.id, "submit", request.lockVersion),
                  "Đã gửi đơn.",
                )}>
                  Gửi đơn
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {message && <p role="status" className={styles.notice}>{message}</p>}
    </section>
  );
}
