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
import { decideAttendanceRequest } from "@/lib/attendance/actions";
import type { Request } from "@/lib/attendance/types";
import {
  attendanceEmployeeLabel,
  attendanceRequestTypeLabel,
  attendanceTimeRangeLabel,
} from "@/lib/attendance/display";
import styles from "./AttendanceWorkspace.module.css";
import AttendanceRequestDetail from "./AttendanceRequestDetail";

interface Props {
  appId: string;
  inbox: Request[];
  canApprove: boolean;
  loading: boolean;
  error?: string;
  refresh: () => Promise<void>;
}

export default function AttendanceApprovals({
  appId, inbox, canApprove, loading, error, refresh,
}: Props) {
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [pendingDecision, setPendingDecision] = useState<{ id: string; action: "approve" | "reject" } | null>(null);

  async function decide(request: Request, action: "approve" | "reject") {
    if (busy) return;
    setBusy(true);
    try {
      const result = action === "reject"
        ? await decideAttendanceRequest(appId, request.id, action, request.lockVersion, reasons[request.id])
        : await decideAttendanceRequest(appId, request.id, action, request.lockVersion);
      if (result.ok) {
        await refresh();
        setPendingDecision(null);
        setMessage(action === "approve" ? "Đã duyệt đơn trong hộp việc." : "Đã từ chối đơn trong hộp việc.");
      } else {
        setMessage(result.message);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={styles.card}>
      <h2>Hộp việc duyệt</h2>
      {canApprove ? (
        inbox.length === 0 ? <p>Không có đơn đang chờ bạn duyệt.</p> : (
          <ul className={styles.requestList}>
            {inbox.map((request) => (
              <li key={request.id} className={styles.requestCard}>
                <div className={styles.requestCardHeader}>
                  <strong>{attendanceRequestTypeLabel(request.type)}</strong>
                  <span className={`${styles.requestBadge} ${styles.requestBadge_submitted}`}>Chờ duyệt</span>
                </div>
                <p className={styles.requestEmployee}>{attendanceEmployeeLabel(request.employee)}</p>
                <p className={styles.requestTime}>{attendanceTimeRangeLabel(request.startsAt, request.endsAt)}</p>
                {request.reason && <p className={styles.requestReason}>Lý do: {request.reason}</p>}
                <AttendanceRequestDetail appId={appId} request={request} />
                <div className={styles.requestActions}>
                  <button type="button" disabled={busy}
                    onClick={() => setPendingDecision({ id: request.id, action: "approve" })}>
                    Phê duyệt
                  </button>
                  <button type="button" className={styles.secondaryButton} disabled={busy}
                    onClick={() => setPendingDecision({ id: request.id, action: "reject" })}>
                    Từ chối
                  </button>
                </div>
                {pendingDecision?.id === request.id && (
                  <div className={styles.requestConfirm}>
                    <strong>{pendingDecision.action === "approve" ? "Xác nhận phê duyệt đơn?" : "Xác nhận từ chối đơn?"}</strong>
                    <p>{attendanceRequestTypeLabel(request.type)} · {attendanceTimeRangeLabel(request.startsAt, request.endsAt)}</p>
                    {pendingDecision.action === "reject" && (
                      <label>Lý do từ chối
                        <input required minLength={3} value={reasons[request.id] ?? ""}
                          onChange={(event) => setReasons((current) => ({
                            ...current, [request.id]: event.target.value,
                          }))} />
                      </label>
                    )}
                    <div className={styles.requestActions}>
                      <button type="button" disabled={busy || (pendingDecision.action === "reject" && (reasons[request.id] ?? "").trim().length < 3)}
                        onClick={() => void decide(request, pendingDecision.action)}>
                        Xác nhận {pendingDecision.action === "approve" ? "duyệt" : "từ chối"}
                      </button>
                      <button type="button" className={styles.secondaryButton} disabled={busy}
                        onClick={() => setPendingDecision(null)}>Hủy</button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )
      ) : !loading && (
        <p role={error ? "alert" : undefined}>{error ?? "Không có quyền xem hộp việc duyệt trong ứng dụng này."}</p>
      )}
      {message && <p role="status" className={styles.notice}>{message}</p>}
    </section>
  );
}
