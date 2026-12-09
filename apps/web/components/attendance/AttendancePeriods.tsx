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
import { useState } from "react";
import {
  confirmAttendancePeriod,
  createAttendancePeriod,
  reconcileAttendancePeriod,
  reviewAttendancePeriod,
} from "@/lib/attendance/actions";
import type {
  AttendancePolicy,
  Event,
  Period,
  Request,
  Review,
} from "@/lib/attendance/types";
import {
  attendanceDateTimeLabel,
  attendanceEmployeeLabel,
  attendanceEventKindLabel,
  attendanceExceptionLabel,
  attendancePolicyVersionLabel,
  attendanceRequestStatusLabel,
  attendanceRequestTypeLabel,
} from "@/lib/attendance/display";
import styles from "./AttendanceWorkspace.module.css";

interface Props {
  appId: string;
  range: { from: string; to: string };
  periods: Period[];
  events: Event[];
  requests: Request[];
  policy?: AttendancePolicy;
  canCreate: boolean;
  canReview: boolean;
  canConfirm: boolean;
  canReconcile: boolean;
  canOpenPayroll: boolean;
  initialPeriodId?: string;
  refresh: () => Promise<void>;
}

export default function AttendancePeriods({
  appId,
  range,
  periods,
  events,
  requests,
  policy,
  canCreate,
  canReview,
  canConfirm,
  canReconcile,
  canOpenPayroll,
  initialPeriodId,
  refresh,
}: Props) {
  const [selectedPeriod, setSelectedPeriod] = useState(initialPeriodId ?? "");
  const [review, setReview] = useState<Review | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [reason, setReason] = useState("");
  const [customRule, setCustomRule] = useState(false);
  const [customVersion, setCustomVersion] = useState("");
  const [customGrace, setCustomGrace] = useState(0);
  const period = periods.find((item) => item.id === selectedPeriod);
  // A revoked share or changed app must not leave an old review visible.
  const currentReview = period ? review : null;

  async function mutate(
    action: () => Promise<{ ok: boolean; message?: string }>,
    success: string,
  ) {
    if (busy) return;
    setBusy(true);
    try {
      const result = await action();
      setReview(null);
      if (result.ok) {
        await refresh();
        setMessage(success);
      } else {
        setMessage(result.message ?? "Không thể xử lý kỳ công.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function reviewSelected() {
    if (!period || !canReview || busy) return;
    setBusy(true);
    try {
      const result = await reviewAttendancePeriod(appId, period.id);
      if (result.ok) {
        setReview(result.data);
        setMessage(
          result.data.exceptions.length
            ? "Còn ngoại lệ; chưa thể xác nhận bảng công."
            : "Đã đối chiếu nguồn. Số phút là thời gian quan sát, không phải lương.",
        );
      } else {
        setReview(null);
        setMessage(result.message);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={styles.card}>
      <h2>Kỳ công và đối soát</h2>
      {!canCreate && !canReview && !canConfirm && !canReconcile && (
        <p>
          {periods.length} kỳ công được phép xem. Xác nhận công yêu cầu quyền
          quản lý.
        </p>
      )}
      {canCreate && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void mutate(
              () =>
                createAttendancePeriod(appId, {
                  startsAt: range.from,
                  endsAt: range.to,
                  timeZone: policy?.timeZone ?? "Asia/Ho_Chi_Minh",
                  ruleVersion: customRule
                    ? customVersion.trim()
                    : (policy?.version ?? ""),
                  lateGraceMinutes: customRule
                    ? customGrace
                    : policy?.lateGraceMinutes,
                }),
              "Đã tạo kỳ công; cần đối soát trước khi xác nhận.",
            );
          }}
        >
          <label>
            <input
              type="checkbox"
              checked={customRule}
              onChange={(event) => setCustomRule(event.target.checked)}
            />
            Dùng phiên bản quy tắc riêng của tenant
          </label>
          {customRule ? (
            <>
              <label>
                Phiên bản quy tắc
                <input
                  required
                  maxLength={80}
                  value={customVersion}
                  onChange={(event) => setCustomVersion(event.target.value)}
                />
              </label>
              <label>
                Ân hạn đi muộn/về sớm (phút)
                <input
                  type="number"
                  required
                  min={0}
                  step={1}
                  value={customGrace}
                  onChange={(event) =>
                    setCustomGrace(Number(event.target.value))
                  }
                />
              </label>
              <p>
                Thay đổi ân hạn cần phiên bản quy tắc mới; kỳ đã xác nhận giữ
                nguyên.
              </p>
            </>
          ) : (
            <p>
              Phiên bản quy tắc: {attendancePolicyVersionLabel(policy?.version)}{" "}
              · Ân hạn {policy?.lateGraceMinutes ?? 0} phút
            </p>
          )}
          <button disabled={busy || (!customRule && !policy)}>
            Tạo kỳ công
          </button>
        </form>
      )}
      <label>
        Kỳ công
        <select
          value={period?.id ?? ""}
          onChange={(event) => {
            setSelectedPeriod(event.target.value);
            setReview(null);
            setMessage("");
          }}
        >
          <option value="">Chọn kỳ công</option>
          {periods.map((item) => (
            <option key={item.id} value={item.id}>
              {attendanceDateTimeLabel(item.startsAt)} —{" "}
              {attendanceDateTimeLabel(item.endsAt)}
            </option>
          ))}
        </select>
      </label>
      {period && (
        <Link
          href={`/app/${appId}/cham-cong/periods?period=${encodeURIComponent(period.id)}`}
        >
          Liên kết tới kỳ công này
        </Link>
      )}
      {period && period.latestRevision > 0 && (
        <div>
          <p>
            Đã xác nhận. Dữ liệu đến muộn cần lập phiên đối soát mới có lý do.
          </p>
          {canOpenPayroll && (
            <p>
              <Link href={`/app/${appId}/tien-luong?tab=periods`}>
                Xem kỳ lương và kiểm tra đầu vào
              </Link>{" "}
              — xác nhận công không tự nạp hoặc tính lương.
            </p>
          )}
        </div>
      )}
      {canReview && (
        <button
          disabled={!period || busy}
          onClick={() => void reviewSelected()}
        >
          Đối soát
        </button>
      )}
      {message && (
        <p role="status" className={styles.notice}>
          {message}
        </p>
      )}
      {currentReview && period && (
        <div>
          <p>
            {currentReview.lines.length} dòng nguồn,{" "}
            {currentReview.exceptions.length} ngoại lệ.
          </p>
          <ul aria-label="Nguồn đối soát">
            {currentReview.lines.map((line) => (
              <li key={line.assignmentId}>
                <details>
                  <summary>
                    Phân ca · {attendanceEmployeeLabel(line.employee)} ·{" "}
                    {line.observedMinutes} phút ghi nhận
                  </summary>
                  <p>
                    Nhân viên: {attendanceEmployeeLabel(line.employee)} · Quy
                    tắc: {attendancePolicyVersionLabel(period.ruleVersion)}
                  </p>
                  {line.punctuality && (
                    <p>
                      Đi muộn {line.punctuality.lateMinutes} phút
                      {line.punctuality.lateMinutes > 0
                        ? line.punctuality.lateWithinGrace
                          ? " (trong ân hạn)"
                          : " (ngoài ân hạn)"
                        : ""}{" "}
                      · Về sớm {line.punctuality.earlyMinutes} phút
                      {line.punctuality.earlyMinutes > 0
                        ? line.punctuality.earlyWithinGrace
                          ? " (trong ân hạn)"
                          : " (ngoài ân hạn)"
                        : ""}{" "}
                      · Ân hạn {line.punctuality.graceMinutes} phút. Không tự
                      trừ công hoặc lương.
                    </p>
                  )}
                  <ul>
                    {line.eventIds.map((id, index) => {
                      const source = events.find((item) => item.id === id);
                      return (
                        <li key={id}>
                          Sự kiện {index + 1}:{" "}
                          {source
                            ? `${attendanceEventKindLabel(source.kind)} lúc ${attendanceDateTimeLabel(source.eventAt)} (nhận ${attendanceDateTimeLabel(source.receivedAt)})`
                            : "Nguồn không có trong phạm vi hoặc kỳ đang xem"}
                        </li>
                      );
                    })}
                    {line.approvedRequestIds.map((id, index) => {
                      const source = requests.find((item) => item.id === id);
                      return (
                        <li key={id}>
                          Đơn {index + 1}:{" "}
                          {source
                            ? `${attendanceRequestTypeLabel(source.type)}, ${attendanceRequestStatusLabel(source.status)}`
                            : "Nguồn không có trong phạm vi hoặc kỳ đang xem"}
                        </li>
                      );
                    })}
                  </ul>
                </details>
              </li>
            ))}
          </ul>
          <ul aria-label="Ngoại lệ">
            {currentReview.exceptions.map((issue, index) => (
              <li key={`${issue.code}-${issue.assignmentId ?? index}`}>
                {attendanceExceptionLabel(issue.code)} ·{" "}
                {attendanceEmployeeLabel(issue.employee)}
              </li>
            ))}
          </ul>
        </div>
      )}
      {period && (canConfirm || canReconcile) && !canReview && (
        <p>
          Không có quyền xem đối soát; API sẽ kiểm tra ngoại lệ và nguồn trước
          khi ghi nhận.
        </p>
      )}
      {period && period.latestRevision > 0 && canReconcile && (
        <div>
          <label>
            Lý do đối soát kỳ đã chốt
            <input
              required
              minLength={10}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          <button
            disabled={
              busy ||
              reason.trim().length < 10 ||
              (canReview &&
                (!currentReview || currentReview.exceptions.length > 0))
            }
            onClick={() =>
              void mutate(
                () =>
                  reconcileAttendancePeriod(appId, period.id, {
                    expectedRevision: period.latestRevision,
                    reason,
                  }),
                "Đã tạo phiên đối soát mới; bản chốt cũ vẫn được giữ.",
              )
            }
          >
            Lập phiên đối soát
          </button>
        </div>
      )}
      {period && period.latestRevision === 0 && canConfirm && (
        <button
          disabled={
            busy ||
            (canReview &&
              (!currentReview || currentReview.exceptions.length > 0))
          }
          onClick={() =>
            void mutate(
              () => confirmAttendancePeriod(appId, period.id),
              "Đã xác nhận bảng công. Chưa phải đã tính lương.",
            )
          }
        >
          Xác nhận bảng công
        </button>
      )}
    </section>
  );
}
