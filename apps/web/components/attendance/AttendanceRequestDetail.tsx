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
import { createAttendanceAdjustment, getAttendanceRequestDetail } from "@/lib/attendance/actions";
import type { Request, RequestDetail } from "@/lib/attendance/types";
import { attendanceDateTimeLabel, attendanceRequestStatusLabel, attendanceTimeRangeLabel } from "@/lib/attendance/display";
import { attendanceDateInput } from "./date-input";
import styles from "./AttendanceWorkspace.module.css";

export default function AttendanceRequestDetail({ appId, request, canApprove = false }: {
  appId: string; request: Request; canApprove?: boolean;
}) {
  const [detail, setDetail] = useState<RequestDetail | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [assignmentId, setAssignmentId] = useState("");
  const [kind, setKind] = useState<"in" | "out">("out");
  const [eventAt, setEventAt] = useState("");
  const [evidence, setEvidence] = useState("");
  const [reason, setReason] = useState("");

  async function open() {
    if (detail || loading) return;
    setLoading(true);
    const result = await getAttendanceRequestDetail(appId, request.id);
    setDetail(result.ok ? result.data : null);
    setError(result.ok ? "" : result.message);
    setLoading(false);
  }

  async function saveAdjustment() {
    if (!detail || saving) return;
    setSaving(true);
    try {
      const result = await createAttendanceAdjustment(appId, request.id, {
        expectedVersion: detail.lockVersion,
        assignmentId: assignmentId || detail.relatedShifts?.[0]?.id || "",
        kind,
        eventAt: attendanceDateInput(eventAt),
        evidence,
        reason,
      });
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      const updated = await getAttendanceRequestDetail(appId, request.id);
      if (updated.ok) setDetail(updated.data);
      setMessage(updated.ok ? "Đã lưu bút toán điều chỉnh." : updated.message);
    } catch {
      setMessage("Thời điểm điều chỉnh không hợp lệ.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <details className={styles.requestDetail} onToggle={(event) => { if (event.currentTarget.open) void open(); }}>
      <summary>Xem chi tiết đơn</summary>
      {loading && <p role="status">Đang mở chi tiết đơn…</p>}
      {error && <p role="alert">{error}</p>}
      {detail && (
        <div className={styles.requestDetailBody}>
          <section className={styles.requestDetailSection}>
            <h3>Thông tin đơn</h3>
            <dl className={styles.requestFacts}>
              <div><dt>Thời gian</dt><dd>{attendanceTimeRangeLabel(detail.startsAt, detail.endsAt)}</dd></div>
              <div><dt>Lý do</dt><dd>{detail.reason || "Không có lý do"}</dd></div>
              <div><dt>Trạng thái</dt><dd>{attendanceRequestStatusLabel(detail.status)}</dd></div>
              {detail.decisionReason && <div><dt>Lý do từ chối</dt><dd>{detail.decisionReason}</dd></div>}
              {detail.decidedAt && <div><dt>Thời điểm xử lý</dt><dd>{attendanceDateTimeLabel(detail.decidedAt)}</dd></div>}
            </dl>
          </section>
          <section className={styles.requestDetailSection}>
            <h3>Ca liên quan</h3>
            {detail.relatedShifts?.length ? (
              <ul>{detail.relatedShifts.map((shift) => (
                <li key={shift.id}>{attendanceTimeRangeLabel(shift.startsAt, shift.endsAt)}</li>
              ))}</ul>
            ) : <p>Không có ca đã phân trong khoảng thời gian này.</p>}
          </section>
          {(detail.type === "correction" || Boolean(detail.adjustments?.length)) && (
            <section className={styles.requestDetailSection}>
              <h3>Bút toán điều chỉnh</h3>
              {detail.adjustments?.length ? (
                <ul>{detail.adjustments.map((adjustment) => (
                  <li key={adjustment.id}>
                    {adjustment.kind === "in" ? "Bổ sung giờ vào" : "Bổ sung giờ ra"} · {attendanceDateTimeLabel(adjustment.eventAt)}
                    {` · Bằng chứng: ${adjustment.evidence} · Lý do: ${adjustment.reason}`}
                  </li>
                ))}</ul>
              ) : <p>Chưa có bút toán điều chỉnh.</p>}
              {canApprove && detail.type === "correction" && detail.status === "approved" &&
                Boolean(detail.relatedShifts?.length) && (
                <form onSubmit={(event) => { event.preventDefault(); void saveAdjustment(); }}>
                  <label>Ca cần điều chỉnh
                    <select value={assignmentId || detail.relatedShifts?.[0]?.id || ""}
                      onChange={(event) => setAssignmentId(event.target.value)}>
                      {detail.relatedShifts?.map((shift) => (
                        <option key={shift.id} value={shift.id}>
                          {attendanceTimeRangeLabel(shift.startsAt, shift.endsAt)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>Loại bút toán
                    <select value={kind} onChange={(event) => setKind(event.target.value as "in" | "out")}>
                      <option value="in">Bổ sung giờ vào</option>
                      <option value="out">Bổ sung giờ ra</option>
                    </select>
                  </label>
                  <label>Thời điểm (giờ Việt Nam, UTC+07)
                    <input required type="datetime-local" value={eventAt}
                      onChange={(event) => setEventAt(event.target.value)} />
                  </label>
                  <label>Bằng chứng
                    <input required minLength={10} maxLength={1000} value={evidence}
                      onChange={(event) => setEvidence(event.target.value)} />
                  </label>
                  <label>Lý do điều chỉnh
                    <input required minLength={10} maxLength={1000} value={reason}
                      onChange={(event) => setReason(event.target.value)} />
                  </label>
                  <button disabled={saving}>Lưu bút toán</button>
                </form>
              )}
              {message && <p role="status">{message}</p>}
            </section>
          )}
          <section className={styles.requestDetailSection}>
            <h3>Lịch sử xử lý</h3>
            {detail.history.length === 0 ? <p>Chưa có chuyển trạng thái.</p> : (
              <ol>{detail.history.map((entry) => (
                <li key={`${entry.lockVersion}-${entry.changedAt}`}>
                  {attendanceRequestStatusLabel(entry.toStatus)} · {attendanceDateTimeLabel(entry.changedAt)}
                  {entry.reason ? ` · ${entry.reason}` : ""}
                </li>
              ))}</ol>
            )}
          </section>
        </div>
      )}
    </details>
  );
}
