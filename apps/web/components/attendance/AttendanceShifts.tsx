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

import { useEffect, useState } from "react";
import { assignAttendanceShift, createAttendanceShift, listAttendanceEmployees } from "@/lib/attendance/actions";
import type { Assignment, Shift } from "@/lib/attendance/types";
import type { AttendanceView } from "@/lib/app-runtime/attendance-pages";
import { attendanceDateInput } from "./date-input";
import { attendanceTimeRangeLabel, attendanceTimeZoneLabel } from "@/lib/attendance/display";
import styles from "./AttendanceWorkspace.module.css";

interface Props {
  appId: string;
  view?: AttendanceView;
  shifts: Shift[];
  assignments: Assignment[];
  canCreateShift: boolean;
  canAssignShift: boolean;
  canReadShifts: boolean;
  canReadAssignments: boolean;
  loading: boolean;
  refresh: () => Promise<void>;
}

export default function AttendanceShifts({
  appId, view, shifts, assignments, canCreateShift, canAssignShift,
  canReadShifts, canReadAssignments, loading, refresh,
}: Props) {
  const [shiftName, setShiftName] = useState("");
  const [shiftFrom, setShiftFrom] = useState("");
  const [shiftTo, setShiftTo] = useState("");
  const [assignedShift, setAssignedShift] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [employees, setEmployees] = useState<{ id: string; employeeCode: string; fullName: string }[]>([]);
  const [employeeError, setEmployeeError] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const showCreate = canCreateShift && view !== "assignments";
  const showAssign = canAssignShift && canReadShifts && view !== "shifts";

  useEffect(() => {
    if (!canAssignShift || !canReadShifts || view === "shifts") return;
    let active = true;
    void listAttendanceEmployees(appId).then((result) => {
      if (!active) return;
      setEmployees(result.ok ? result.data : []);
      setEmployeeError(result.ok ? "" : result.message);
    });
    return () => { active = false; };
  }, [appId, canAssignShift, canReadShifts, view]);

  async function mutate(action: () => Promise<{ ok: boolean; message?: string }>, success: string) {
    if (busy) return;
    setBusy(true);
    try {
      const result = await action();
      if (result.ok) {
        await refresh();
        setMessage(success);
      } else {
        setMessage(result.message ?? "Không thể thay đổi ca.");
      }
    } catch {
      setMessage("Dữ liệu ngày giờ không hợp lệ. Vui lòng kiểm tra và thử lại.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={styles.card}>
      <h2>{view === "assignments" ? "Phân ca" : "Ca làm việc"}</h2>
      {!canReadShifts && <p role="alert">Bạn không có quyền xem ca làm việc.</p>}
      {canReadShifts && !loading && !shifts.length && (
        <p>Chưa có ca. Người phụ trách cần cấu hình và cấp quyền nguồn nhân viên trước khi phân ca.</p>
      )}
      {canReadShifts && <ul>
        {shifts.map((shift) => (
          <li key={shift.id}>
            {shift.name} · {attendanceTimeRangeLabel(shift.startsAt, shift.endsAt, shift.timeZone)} ({attendanceTimeZoneLabel(shift.timeZone)})
          </li>
        ))}
      </ul>}
      {(showCreate || showAssign) && (
        <details>
          <summary>{showCreate && showAssign ? "Tạo ca và phân ca"
            : showCreate ? "Tạo ca" : "Phân ca"}</summary>
          <p>Chọn nhân viên từ module Nhân sự của ứng dụng hiện tại. API kiểm tra quyền và trạng thái hồ sơ trước khi phân ca.</p>
          {showCreate && (
            <form onSubmit={(event) => {
              event.preventDefault();
              void mutate(() => createAttendanceShift(appId, {
                name: shiftName,
                timeZone: "Asia/Ho_Chi_Minh",
                startsAt: attendanceDateInput(shiftFrom),
                endsAt: attendanceDateInput(shiftTo),
              }), "Đã tạo ca.");
            }}>
              <label>Tên ca <input required value={shiftName} onChange={(event) => setShiftName(event.target.value)} /></label>
              <label>Bắt đầu (giờ Việt Nam, UTC+07) <input required type="datetime-local" value={shiftFrom} onChange={(event) => setShiftFrom(event.target.value)} /></label>
              <label>Kết thúc (giờ Việt Nam, UTC+07) <input required type="datetime-local" value={shiftTo} onChange={(event) => setShiftTo(event.target.value)} /></label>
              <button disabled={busy}>Tạo ca</button>
            </form>
          )}
          {showAssign && (
            <form onSubmit={(event) => {
              event.preventDefault();
              void mutate(() => assignAttendanceShift(appId, assignedShift, {
                sourceAppId: appId, employeeId,
              }), "Đã phân ca.");
            }}>
              <label>Ca
                <select required value={assignedShift} onChange={(event) => setAssignedShift(event.target.value)}>
                  <option value="">Chọn ca</option>
                  {shifts.map((shift) => <option key={shift.id} value={shift.id}>{shift.name}</option>)}
                </select>
              </label>
              <label>Nhân viên
                <select required value={employeeId} onChange={(event) => setEmployeeId(event.target.value)}>
                  <option value="">Chọn nhân viên</option>
                  {employees.map((employee) => (
                    <option key={employee.id} value={employee.id}>{employee.employeeCode} · {employee.fullName}</option>
                  ))}
                </select>
              </label>
              {employeeError && <p role="alert">{employeeError}</p>}
              <button disabled={busy || employees.length === 0}>Phân ca</button>
            </form>
          )}
        </details>
      )}
      {message && <p role="status">{message}</p>}
      {view !== "shifts" && (canReadAssignments
        ? <p>{assignments.length} phân ca được phép xem trong kỳ.</p>
        : <p role="alert">Bạn không có quyền xem phân ca.</p>)}
    </section>
  );
}
