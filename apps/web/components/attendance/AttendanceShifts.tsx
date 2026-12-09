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
import { assignAttendanceShift, listAttendanceEmployees } from "@/lib/attendance/actions";
import { createShiftTemplate, listShiftTemplates, scheduleShiftTemplate, type ShiftTemplate } from "@/lib/attendance/scheduling-actions";
import type { Assignment, Shift } from "@/lib/attendance/types";
import type { AttendanceView } from "@/lib/app-runtime/attendance-pages";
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

const weekdays = [
  { day: 1, label: "Thứ Hai" }, { day: 2, label: "Thứ Ba" },
  { day: 3, label: "Thứ Tư" }, { day: 4, label: "Thứ Năm" },
  { day: 5, label: "Thứ Sáu" }, { day: 6, label: "Thứ Bảy" },
  { day: 0, label: "Chủ nhật" },
];

function previewDates(from: string, to: string, selected: number[], excluded: string[]): string[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) return [];
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end) ||
    new Date(start).toISOString().slice(0, 10) !== from ||
    new Date(end).toISOString().slice(0, 10) !== to ||
    end < start || (end - start) / 86_400_000 >= 62) return [];
  const dates: string[] = [];
  for (let day = start; day <= end; day += 86_400_000) {
    const date = new Date(day).toISOString().slice(0, 10);
    if (selected.includes(new Date(day).getUTCDay()) && !excluded.includes(date)) dates.push(date);
  }
  return dates;
}

export default function AttendanceShifts({
  appId, view, shifts, assignments, canCreateShift, canAssignShift,
  canReadShifts, canReadAssignments, loading, refresh,
}: Props) {
  const [shiftName, setShiftName] = useState("");
  const [shiftFrom, setShiftFrom] = useState("08:00");
  const [shiftTo, setShiftTo] = useState("17:00");
  const [breakFrom, setBreakFrom] = useState("12:00");
  const [breakTo, setBreakTo] = useState("13:00");
  const [templates, setTemplates] = useState<ShiftTemplate[]>([]);
  const [templateError, setTemplateError] = useState("");
  const [templateId, setTemplateId] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [selectedDays, setSelectedDays] = useState([1, 2, 3, 4, 5]);
  const [excludedText, setExcludedText] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [assignedShift, setAssignedShift] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [employees, setEmployees] = useState<{ id: string; employeeCode: string; fullName: string }[]>([]);
  const [employeeError, setEmployeeError] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const showCreate = canCreateShift && view !== "assignments";
  const showAssign = canAssignShift && canReadShifts && view !== "shifts";
  const excludedDates = excludedText.split(/[\s,;]+/).filter(Boolean);
  const invalidExclusions = excludedDates.some((date) =>
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !Number.isFinite(Date.parse(`${date}T00:00:00Z`)) ||
    new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date ||
    date < fromDate || date > toDate) || excludedDates.length > 62;
  const preview = previewDates(fromDate, toDate, selectedDays, excludedDates);
  const selectedTemplate = templates.find((template) => template.id === templateId);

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

  useEffect(() => {
    if (!canReadShifts) return;
    let active = true;
    void listShiftTemplates(appId).then((result) => {
      if (!active) return;
      setTemplates(result.ok ? result.data : []);
      setTemplateError(result.ok ? "" : result.message);
    });
    return () => { active = false; };
  }, [appId, canReadShifts]);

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
            {new Date(shift.endsAt).getTime() - new Date(shift.startsAt).getTime() > 86_400_000 &&
              <span role="alert"> · Ca nhiều ngày cũ: không thể phân thêm hoặc chốt công như một ca đơn.</span>}
          </li>
        ))}
      </ul>}
      {canReadShifts && (
        <div>
          <h3>Mẫu ca (giờ cho một ngày)</h3>
          {templateError && <p role="alert">{templateError}</p>}
          {templates.length === 0 && !templateError && <p>Chưa có mẫu ca. Tạo mẫu trước khi lập lịch nhiều ngày.</p>}
          <ul>{templates.map((template) => (
            <li key={template.id}>{template.name} · {template.startsAt}–{template.endsAt}
              {template.breakStartsAt && template.breakEndsAt && ` · nghỉ ${template.breakStartsAt}–${template.breakEndsAt}`} (Giờ Việt Nam)</li>
          ))}</ul>
        </div>
      )}
      {(showCreate || showAssign) && (
        <details>
          <summary>{showCreate && showAssign ? "Tạo mẫu ca và phân lịch"
            : showCreate ? "Tạo mẫu ca" : "Phân lịch"}</summary>
          <p>Chọn nhân viên từ module Nhân sự của ứng dụng hiện tại. API kiểm tra quyền và trạng thái hồ sơ trước khi phân ca.</p>
          {showCreate && (
            <form onSubmit={(event) => {
              event.preventDefault();
              void mutate(async () => {
                const result = await createShiftTemplate(appId, {
                name: shiftName,
                timeZone: "Asia/Ho_Chi_Minh",
                startsAt: shiftFrom,
                endsAt: shiftTo,
                breakStartsAt: breakFrom || null,
                breakEndsAt: breakTo || null,
                });
                if (result.ok) {
                  setTemplates((current) => [result.data, ...current]);
                  setTemplateId(result.data.id);
                }
                return result;
              }, "Đã tạo mẫu ca. Chọn ngày và nhân viên để phân lịch.");
            }}>
              <label>Tên mẫu ca <input required value={shiftName} onChange={(event) => setShiftName(event.target.value)} /></label>
              <label>Giờ vào (Việt Nam) <input required type="time" value={shiftFrom} onChange={(event) => setShiftFrom(event.target.value)} /></label>
              <label>Giờ ra (Việt Nam) <input required type="time" value={shiftTo} onChange={(event) => setShiftTo(event.target.value)} /></label>
              <label>Bắt đầu nghỉ (tùy chọn, ca trong ngày) <input type="time" value={breakFrom} onChange={(event) => setBreakFrom(event.target.value)} /></label>
              <label>Kết thúc nghỉ (tùy chọn, ca trong ngày) <input type="time" value={breakTo} onChange={(event) => setBreakTo(event.target.value)} /></label>
              <p>Ca qua đêm không cấu hình giờ nghỉ ở mẫu này. Giờ nghỉ chỉ để tham chiếu, chưa tự trừ khỏi số phút chấm công hoặc tính lương.</p>
              <button disabled={busy || shiftFrom === shiftTo}>Lưu mẫu ca</button>
            </form>
          )}
          {showAssign && (
            <form onSubmit={(event) => {
              event.preventDefault();
              if (!confirmed || !preview.length || invalidExclusions) return;
              void mutate(async () => {
                const result = await scheduleShiftTemplate(appId, templateId, {
                  employee: { sourceAppId: appId, employeeId },
                  fromDate, toDate, weekdays: selectedDays, excludedDates,
                });
                if (result.ok) setConfirmed(false);
                return result;
              }, `Đã phân ${preview.length} ca theo từng ngày.`);
            }}>
              <h3>Phân lịch từ mẫu ca</h3>
              <label>Mẫu ca
                <select required value={templateId} onChange={(event) => { setTemplateId(event.target.value); setConfirmed(false); }}>
                  <option value="">Chọn mẫu ca</option>
                  {templates.map((template) => <option key={template.id} value={template.id}>{template.name} · {template.startsAt}–{template.endsAt}</option>)}
                </select>
              </label>
              <label>Nhân viên
                  <select required value={employeeId} onChange={(event) => { setEmployeeId(event.target.value); setConfirmed(false); }}>
                  <option value="">Chọn nhân viên</option>
                  {employees.map((employee) => (
                    <option key={employee.id} value={employee.id}>{employee.employeeCode} · {employee.fullName}</option>
                  ))}
                </select>
              </label>
              <label>Từ ngày <input required type="date" value={fromDate} onChange={(event) => { setFromDate(event.target.value); setConfirmed(false); }} /></label>
              <label>Đến ngày <input required type="date" value={toDate} onChange={(event) => { setToDate(event.target.value); setConfirmed(false); }} /></label>
              <fieldset>
                <legend>Ngày làm việc (mặc định thứ Hai–thứ Sáu, có thể đổi)</legend>
                {weekdays.map(({ day, label }) => (
                  <label key={day}>
                    <input type="checkbox" checked={selectedDays.includes(day)}
                      onChange={() => {
                        setSelectedDays((current) => current.includes(day)
                          ? current.filter((item) => item !== day) : [...current, day]);
                        setConfirmed(false);
                      }} /> {label}
                  </label>
                ))}
              </fieldset>
              <label>Ngày loại trừ (ví dụ ngày lễ, cách nhau bằng dấu phẩy)
                <input placeholder="2026-12-25, 2026-12-31" value={excludedText}
                  onChange={(event) => { setExcludedText(event.target.value); setConfirmed(false); }} />
              </label>
              <p>Ngày lễ không tự loại trừ; người phân lịch phải kiểm tra và nhập ngày cần bỏ qua.</p>
              {invalidExclusions && <p role="alert">Ngày loại trừ phải theo YYYY-MM-DD và nằm trong khoảng đã chọn.</p>}
              {fromDate && toDate && !preview.length && <p role="alert">Không có ngày hợp lệ hoặc khoảng chọn quá 62 ngày.</p>}
              {preview.length > 0 && selectedTemplate && (
                <div>
                  <p role="status">Xem trước: {preview.length} ca {selectedTemplate.name} cho nhân viên đã chọn, từ {preview[0]} đến {preview.at(-1)}. Kiểm tra ngày nghỉ và ca trùng trước khi xác nhận.</p>
                  <details>
                    <summary>Xem {preview.length} ngày phân ca</summary>
                    <ul>{preview.map((date) => <li key={date}>{date} · {selectedTemplate.startsAt}–{selectedTemplate.endsAt} (Giờ Việt Nam)</li>)}</ul>
                  </details>
                </div>
              )}
              <label><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
                Tôi đã kiểm tra ngày làm việc, ngày nghỉ và xác nhận phân lịch.</label>
              {employeeError && <p role="alert">{employeeError}</p>}
              <button disabled={busy || employees.length === 0 || !templateId || !preview.length || invalidExclusions || !confirmed}>Phân lịch {preview.length} ngày</button>
            </form>
          )}
          {showAssign && shifts.length > 0 && (
            <form onSubmit={(event) => {
              event.preventDefault();
              void mutate(() => assignAttendanceShift(appId, assignedShift, {
                sourceAppId: appId, employeeId,
              }), "Đã phân ca đơn lẻ.");
            }}>
              <h3>Phân ca đơn lẻ đã tạo trước đây</h3>
              <label>Ca có sẵn
                <select required value={assignedShift} onChange={(event) => setAssignedShift(event.target.value)}>
                  <option value="">Chọn ca</option>
                  {shifts.map((shift) => <option key={shift.id} value={shift.id}
                    disabled={new Date(shift.endsAt).getTime() - new Date(shift.startsAt).getTime() > 86_400_000}>
                    {shift.name} · {attendanceTimeRangeLabel(shift.startsAt, shift.endsAt, shift.timeZone)}
                  </option>)}
                </select>
              </label>
              <button disabled={busy || !employeeId}>Gán ca đơn lẻ cho nhân viên đã chọn</button>
            </form>
          )}
        </details>
      )}
      {message && <p role="status">{message}</p>}
      {view !== "shifts" && (canReadAssignments
        ? <div>
            <p>{assignments.length} phân ca được phép xem trong kỳ.</p>
            <ul>{assignments.map((assignment) => (
              <li key={assignment.id}>
                {attendanceTimeRangeLabel(assignment.startsAt, assignment.endsAt, "Asia/Ho_Chi_Minh")}
                {employees.find((employee) => employee.id === assignment.employee.employeeId)?.fullName
                  ? ` · ${employees.find((employee) => employee.id === assignment.employee.employeeId)?.fullName}`
                  : ""}
              </li>
            ))}</ul>
          </div>
        : <p role="alert">Bạn không có quyền xem phân ca.</p>)}
    </section>
  );
}
