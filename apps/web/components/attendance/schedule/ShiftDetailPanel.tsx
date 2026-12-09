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
import { useCallback, useEffect, useRef, useState } from "react";
import styles from "./LichCa.module.css";
import {
  cancelShift,
  editShift,
  getDailyShift,
  previewShiftEdit,
} from "@/lib/attendance/schedule/actions";
import {
  localTimeOf,
  shiftStatusLabel,
  shiftTimeLabel,
} from "@/lib/attendance/schedule/model";
import type {
  DailyShiftDetail,
  ScheduleEmployee,
} from "@/lib/attendance/schedule/types";

const ACTION_LABEL = {
  created: "Tạo",
  changed: "Thay đổi",
  cancelled: "Hủy",
} as const;
const MIN_REASON = 10;

export interface ShiftDetailPanelProps {
  appId: string;
  shiftId: string;
  /** Tên lấy từ danh sách nhân viên của app; API chi tiết ca không trả tên. */
  employee?: ScheduleEmployee | null;
  templateName?: string | null;
  canChange: boolean;
  onClose: () => void;
  onChanged: () => void;
}

/**
 * Chi tiết một ca theo ngày, xem tác động trước khi đổi giờ, hoặc hủy ca.
 * Hủy gửi expectedVersion + lý do; ca đã có chấm công/đơn/kỳ chốt bị server
 * chặn (409 SCHEDULE_EVIDENCE_LOCKED) và chuyển sang đơn điều chỉnh.
 */
export default function ShiftDetailPanel({
  appId,
  shiftId,
  employee = null,
  templateName = null,
  canChange,
  onClose,
  onChanged,
}: ShiftDetailPanelProps) {
  const [detail, setDetail] = useState<DailyShiftDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [editing, setEditing] = useState(false);
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [editPreview, setEditPreview] = useState<{
    previewToken: string;
    from: { startsAt: string; endsAt: string };
    to: { startsAt: string; endsAt: string };
  } | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [locked, setLocked] = useState(false);
  const [message, setMessage] = useState<{
    text: string;
    error?: boolean;
  } | null>(null);
  const headingRef = useRef<HTMLHeadingElement | null>(null);

  const [reload, setReload] = useState(0);
  const load = useCallback(() => setReload((value) => value + 1), []);

  useEffect(() => {
    let active = true;
    void getDailyShift(appId, shiftId).then((result) => {
      if (!active) return;
      if (!result.ok) {
        setDetail(null);
        setError(result.message);
        return;
      }
      setError(null);
      setDetail(result.data);
      setEditPreview(null);
    });
    return () => {
      active = false;
    };
  }, [appId, shiftId, reload]);

  useEffect(() => {
    headingRef.current?.focus();
    function onKey(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const shift = detail?.shift;
  const blocked = Boolean(
    shift &&
    (locked ||
      shift.flags?.hasEvents ||
      shift.flags?.periodLocked ||
      shift.status === "cancelled"),
  );
  const reasonOk = reason.trim().length >= MIN_REASON;
  const who = employee ?? detail?.employee ?? null;

  async function runCancel() {
    if (!shift || !reasonOk) return;
    setBusy(true);
    setMessage(null);
    const result = await cancelShift(
      appId,
      shiftId,
      shift.lockVersion,
      reason.trim(),
    );
    setBusy(false);
    if (!result.ok) {
      setMessage({ text: result.message, error: true });
      if (result.code === "SCHEDULE_EVIDENCE_LOCKED") {
        setLocked(true);
        setCancelling(false);
      } else if (result.status === 409) {
        load();
      }
      return;
    }
    setMessage({ text: "Đã hủy ca." });
    setCancelling(false);
    setReason("");
    load();
    onChanged();
  }

  async function runEditPreview() {
    if (!shift || !startTime || !endTime || startTime === endTime) return;
    setBusy(true);
    setMessage(null);
    const result = await previewShiftEdit(appId, shiftId, {
      expectedVersion: shift.lockVersion,
      startsAt: startTime,
      endsAt: endTime,
    });
    setBusy(false);
    if (!result.ok) {
      setMessage({ text: result.message, error: true });
      if (result.code === "SCHEDULE_EVIDENCE_LOCKED") setLocked(true);
      if (result.status === 409) load();
      return;
    }
    setEditPreview(result.data);
  }

  async function runEdit() {
    if (!shift || !editPreview || !reasonOk) return;
    setBusy(true);
    const result = await editShift(appId, shiftId, {
      expectedVersion: shift.lockVersion,
      startsAt: startTime,
      endsAt: endTime,
      previewToken: editPreview.previewToken,
      reason: reason.trim(),
    });
    setBusy(false);
    if (!result.ok) {
      setEditPreview(null);
      setMessage({ text: result.message, error: true });
      if (result.code === "SCHEDULE_EVIDENCE_LOCKED") setLocked(true);
      if (result.status === 409) load();
      return;
    }
    setMessage({ text: "Đã đổi giờ ca." });
    setEditing(false);
    setReason("");
    load();
    onChanged();
  }

  return (
    <>
      <div className={styles.backdrop} onClick={onClose} aria-hidden="true" />
      <aside
        className={styles.panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ca-chi-tiet-title"
      >
        <div className={styles.actions}>
          <h2 id="ca-chi-tiet-title" ref={headingRef} tabIndex={-1}>
            Chi tiết ca
          </h2>
          <button type="button" className="button secondary" onClick={onClose}>
            Đóng
          </button>
        </div>
        {error && (
          <p role="alert" className={`${styles.notice} ${styles.error}`}>
            {error}
          </p>
        )}
        {!detail && !error && <p className={styles.hint}>Đang tải…</p>}
        {shift && (
          <>
            <dl className={styles.details}>
              <dt>Nhân viên</dt>
              <dd>
                {who
                  ? `${who.fullName} · ${who.employeeCode}`
                  : "Nhân viên liên quan"}
              </dd>
              <dt>Ngày</dt>
              <dd>{shift.localStartDate}</dd>
              <dt>Giờ</dt>
              <dd>{shiftTimeLabel(shift)}</dd>
              <dt>Mẫu ca</dt>
              <dd>
                {templateName ?? (shift.templateId ? "Mẫu ca" : "Ca tạo riêng")}
              </dd>
              <dt>Nguồn</dt>
              <dd>{shift.batchId ? "Đợt phân lịch" : "Tạo riêng"}</dd>
              {shift.breakSnapshot && (
                <>
                  <dt>Giờ nghỉ</dt>
                  <dd>
                    {shift.breakSnapshot.startsAt}–{shift.breakSnapshot.endsAt}{" "}
                    (tham chiếu, chưa trừ công)
                  </dd>
                </>
              )}
              <dt>Trạng thái</dt>
              <dd>{shiftStatusLabel(shift)}</dd>
            </dl>
            {blocked && shift.status !== "cancelled" && (
              <p className={styles.notice}>
                Ca đã có lượt chấm công, đơn hoặc thuộc kỳ đã chốt nên không hủy
                trực tiếp được. Hãy dùng{" "}
                <Link href={`/app/${appId}/cham-cong/requests`}>
                  đơn điều chỉnh
                </Link>
                .
              </p>
            )}
            {canChange && !blocked && !cancelling && !editing && (
              <div className={styles.actions}>
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => {
                    setStartTime(localTimeOf(shift.startsAt));
                    setEndTime(localTimeOf(shift.endsAt));
                    setEditPreview(null);
                    setEditing(true);
                  }}
                >
                  Đổi giờ
                </button>
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => setCancelling(true)}
                >
                  Hủy ca
                </button>
              </div>
            )}
            {editing && !blocked && (
              <div className={styles.card}>
                <label className={styles.field}>
                  Giờ bắt đầu
                  <input
                    type="time"
                    value={startTime}
                    onChange={(event) => {
                      setStartTime(event.target.value);
                      setEditPreview(null);
                    }}
                  />
                </label>
                <label className={styles.field}>
                  Giờ kết thúc (+1 ngày nếu sớm hơn giờ bắt đầu)
                  <input
                    type="time"
                    value={endTime}
                    onChange={(event) => {
                      setEndTime(event.target.value);
                      setEditPreview(null);
                    }}
                  />
                </label>
                <label className={styles.field}>
                  Lý do đổi giờ (ít nhất {MIN_REASON} ký tự)
                  <textarea
                    rows={2}
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                  />
                </label>
                {editPreview && (
                  <p role="status" className={styles.notice}>
                    Xem tác động: {localTimeOf(editPreview.from.startsAt)}–
                    {localTimeOf(editPreview.from.endsAt)}
                    {" → "}
                    {localTimeOf(editPreview.to.startsAt)}–
                    {localTimeOf(editPreview.to.endsAt)}. Không chuyển ca sang
                    nhân viên khác.
                  </p>
                )}
                <div className={styles.actions}>
                  <button
                    type="button"
                    className="button secondary"
                    disabled={
                      busy || !startTime || !endTime || startTime === endTime
                    }
                    onClick={() => void runEditPreview()}
                  >
                    Xem tác động
                  </button>
                  <button
                    type="button"
                    className="button primary"
                    disabled={busy || !reasonOk || !editPreview}
                    onClick={() => void runEdit()}
                  >
                    Lưu thay đổi
                  </button>
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => {
                      setEditing(false);
                      setEditPreview(null);
                    }}
                  >
                    Thôi
                  </button>
                </div>
              </div>
            )}
            {cancelling && (
              <div className={styles.card}>
                <label className={styles.field}>
                  Lý do hủy (ít nhất {MIN_REASON} ký tự)
                  <textarea
                    rows={2}
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                  />
                </label>
                <div className={styles.actions}>
                  <button
                    type="button"
                    className="button primary"
                    disabled={busy || !reasonOk}
                    onClick={() => void runCancel()}
                  >
                    Xác nhận hủy ca
                  </button>
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => setCancelling(false)}
                  >
                    Thôi
                  </button>
                </div>
              </div>
            )}
            {message && (
              <p
                role="status"
                className={`${styles.notice} ${message.error ? styles.error : ""}`}
              >
                {message.text}
              </p>
            )}
            <div>
              <h3 className={styles.hint}>Lịch sử</h3>
              {detail!.history.length === 0 && (
                <p className={styles.hint}>Chưa có thay đổi.</p>
              )}
              <ol className={styles.history}>
                {detail!.history.map((entry, index) => (
                  <li key={`${entry.at}-${index}`}>
                    {ACTION_LABEL[entry.action]} ·{" "}
                    {new Date(entry.at).toLocaleString("vi-VN", {
                      timeZone: "Asia/Ho_Chi_Minh",
                    })}
                    {entry.action === "changed" &&
                    entry.toStartsAt &&
                    entry.toEndsAt
                      ? ` · ${localTimeOf(entry.toStartsAt)}–${localTimeOf(entry.toEndsAt)}`
                      : ""}
                    {entry.reason ? ` · ${entry.reason}` : ""}
                  </li>
                ))}
              </ol>
            </div>
          </>
        )}
      </aside>
    </>
  );
}
