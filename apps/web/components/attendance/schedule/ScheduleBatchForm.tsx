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

import { useMemo, useRef, useState } from "react";
import styles from "./LichCa.module.css";
import {
  applySchedule,
  previewSchedule,
} from "@/lib/attendance/schedule/actions";
import {
  WEEKDAY_LABELS,
  daysBetween,
  employeeKey,
  previewFingerprint,
  shiftTimeLabel,
} from "@/lib/attendance/schedule/model";
import type {
  ScheduleEmployee,
  SchedulePreview,
  SchedulePreviewInput,
  ShiftTemplate,
} from "@/lib/attendance/schedule/types";

const STATUS_LABEL = {
  ready: "Sẽ tạo",
  existing: "Ngày đã có ca",
  overlap: "Trùng giờ ca khác",
  closed_period: "Kỳ công đã chốt",
  unavailable: "Nhân viên không hợp lệ",
  holiday: "Ngày nghỉ/lễ (cần chọn ngoại lệ)",
} as const;

const MAX_DAYS = 62;
const MAX_EMPLOYEES = 100;

function newKey(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export interface ScheduleBatchFormProps {
  appId: string;
  templates: ShiftTemplate[];
  employees: ScheduleEmployee[];
  defaultMonthStart: string;
  onApplied?: () => void;
  teamId?: string;
}

/**
 * Phân lịch: chọn mẫu/thứ/ngày loại/nhân viên → Xem trước (API) → Xác nhận.
 * Mọi thay đổi đầu vào làm bản xem trước hết hiệu lực; chỉ báo "đã phân"
 * khi API xác nhận; 409 bắt buộc xem trước lại.
 */
export default function ScheduleBatchForm({
  appId,
  templates,
  employees,
  defaultMonthStart,
  onApplied,
  teamId,
}: ScheduleBatchFormProps) {
  const [templateId, setTemplateId] = useState(templates[0]?.id ?? "");
  const [selected, setSelected] = useState<string[]>([]);
  const [fromDate, setFromDate] = useState(defaultMonthStart);
  const [toDate, setToDate] = useState(defaultMonthStart);
  const [weekdays, setWeekdays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [excluded, setExcluded] = useState<string[]>([]);
  const [excludeDraft, setExcludeDraft] = useState("");
  const [holidayDate, setHolidayDate] = useState("");
  const [holidayReason, setHolidayReason] = useState("");
  const [holidayOverrides, setHolidayOverrides] = useState<
    { date: string; reason: string }[]
  >([]);
  const [search, setSearch] = useState("");
  const [preview, setPreview] = useState<SchedulePreview | null>(null);
  const [previewFor, setPreviewFor] = useState<string | null>(null);
  const [previewInput, setPreviewInput] = useState<SchedulePreviewInput | null>(
    null,
  );
  const [busy, setBusy] = useState<"preview" | "apply" | null>(null);
  const [message, setMessage] = useState<{
    text: string;
    error?: boolean;
  } | null>(null);
  const idempotencyKey = useRef<string>(newKey());

  const byKey = useMemo(
    () =>
      new Map(employees.map((item) => [employeeKey(item.employeeRef), item])),
    [employees],
  );

  const input: SchedulePreviewInput = useMemo(
    () => ({
      templateId,
      employeeRefs: selected
        .map((key) => byKey.get(key)?.employeeRef)
        .filter((ref): ref is NonNullable<typeof ref> => Boolean(ref)),
      fromDate,
      toDate,
      weekdays,
      excludedDates: excluded,
      ...(teamId ? { teamId } : {}),
      ...(holidayOverrides.length ? { holidayOverrides } : {}),
    }),
    [
      templateId,
      selected,
      byKey,
      fromDate,
      toDate,
      weekdays,
      excluded,
      teamId,
      holidayOverrides,
    ],
  );
  const fingerprint = previewFingerprint(input);
  const stale = Boolean(preview) && previewFor !== fingerprint;

  const dayCount =
    fromDate && toDate && toDate >= fromDate
      ? daysBetween(fromDate, toDate).length
      : 0;
  const inputError = !templateId
    ? "Chọn mẫu ca."
    : input.employeeRefs.length === 0
      ? "Chọn ít nhất một nhân viên."
      : input.employeeRefs.length > MAX_EMPLOYEES
        ? `Mỗi lần phân tối đa ${MAX_EMPLOYEES} nhân viên.`
        : !fromDate || !toDate || toDate < fromDate
          ? "Khoảng ngày chưa hợp lệ."
          : dayCount > MAX_DAYS
            ? `Mỗi lần phân tối đa ${MAX_DAYS} ngày.`
            : weekdays.length === 0
              ? "Chọn ít nhất một thứ trong tuần."
              : null;

  const canApply =
    Boolean(preview) &&
    !stale &&
    busy === null &&
    preview!.canApply &&
    preview!.summary.toCreate > 0;

  async function runPreview() {
    if (inputError) {
      setMessage({ text: inputError, error: true });
      return;
    }
    setBusy("preview");
    setMessage(null);
    const result = await previewSchedule(appId, input);
    setBusy(null);
    if (!result.ok) {
      setPreview(null);
      setPreviewFor(null);
      setMessage({ text: result.message, error: true });
      return;
    }
    setPreview(result.data);
    setPreviewFor(fingerprint);
    setPreviewInput(input);
    idempotencyKey.current = newKey();
  }

  async function runApply() {
    if (!preview || stale || !previewInput) return;
    setBusy("apply");
    setMessage(null);
    // Gửi đúng lựa chọn đã xem trước; server kiểm lại token trong transaction.
    const result = await applySchedule(
      appId,
      previewInput,
      preview.previewToken,
      idempotencyKey.current,
    );
    setBusy(null);
    if (!result.ok) {
      if (result.status === 409) {
        // Preview đã cũ: không coi là đã phân, bắt xem trước lại.
        setPreview(null);
        setPreviewFor(null);
      }
      setMessage({ text: result.message, error: true });
      return;
    }
    setMessage({
      text: result.data.replayed
        ? `Đợt này đã được phân trước đó (${result.data.created} ca). Lịch bên dưới đã được tải lại.`
        : `Đã phân ${result.data.created} ca. Lịch bên dưới đã được tải lại.`,
    });
    setPreview(null);
    setPreviewFor(null);
    setSelected([]);
    onApplied?.();
  }

  function toggle<T>(list: T[], value: T): T[] {
    return list.includes(value)
      ? list.filter((item) => item !== value)
      : [...list, value];
  }

  const q = search.trim().toLocaleLowerCase("vi");
  const visibleEmployees = employees.filter(
    (item) =>
      !q ||
      item.fullName.toLocaleLowerCase("vi").includes(q) ||
      item.employeeCode.toLocaleLowerCase("vi").includes(q),
  );

  return (
    <section className={styles.card} aria-labelledby="phan-lich-title">
      <h2 id="phan-lich-title">Phân lịch theo mẫu ca</h2>
      <p className={styles.hint}>
        Chọn mẫu ca, khoảng ngày và nhân viên rồi bấm Xem trước. Hệ thống kiểm
        tra trùng ca và hiệu lực nhân viên trước khi cho xác nhận.
      </p>
      <div className={styles.formGrid}>
        <label>
          Mẫu ca
          <select
            value={templateId}
            onChange={(event) => setTemplateId(event.target.value)}
          >
            {templates.length === 0 && <option value="">Chưa có mẫu ca</option>}
            {templates.map((template) => (
              <option key={template.id} value={template.id}>
                {template.name} ({template.startsAt}–{template.endsAt})
              </option>
            ))}
          </select>
        </label>
        <label>
          Từ ngày
          <input
            type="date"
            value={fromDate}
            onChange={(event) => setFromDate(event.target.value)}
          />
        </label>
        <label>
          Đến ngày
          <input
            type="date"
            value={toDate}
            onChange={(event) => setToDate(event.target.value)}
          />
        </label>
      </div>
      <div className={styles.field}>
        <span>Phân ca ngày nghỉ/lễ (cần chọn ngoại lệ và nêu lý do)</span>
        <div className={styles.actions}>
          <input
            type="date"
            aria-label="Ngày nghỉ/lễ ngoại lệ"
            value={holidayDate}
            onChange={(event) => setHolidayDate(event.target.value)}
          />
          <input
            type="text"
            aria-label="Lý do phân ngày nghỉ/lễ"
            value={holidayReason}
            onChange={(event) => setHolidayReason(event.target.value)}
            maxLength={1000}
          />
          <button
            type="button"
            className="button secondary"
            disabled={
              !holidayDate ||
              !holidayReason.trim() ||
              holidayOverrides.some((row) => row.date === holidayDate)
            }
            onClick={() => {
              setHolidayOverrides((rows) => [
                ...rows,
                { date: holidayDate, reason: holidayReason.trim() },
              ]);
              setHolidayDate("");
              setHolidayReason("");
            }}
          >
            Thêm ngoại lệ
          </button>
        </div>
        {holidayOverrides.length > 0 && (
          <ul className={styles.chips}>
            {holidayOverrides.map((row) => (
              <li key={row.date}>
                {row.date} · {row.reason}
                <button
                  type="button"
                  aria-label={`Bỏ ngoại lệ ${row.date}`}
                  onClick={() =>
                    setHolidayOverrides((rows) =>
                      rows.filter((item) => item.date !== row.date),
                    )
                  }
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <fieldset className={styles.weekdays}>
        <legend className={styles.hint}>Áp dụng các thứ</legend>
        {WEEKDAY_LABELS.map((label, index) => (
          <label key={label}>
            <input
              type="checkbox"
              checked={weekdays.includes(index + 1)}
              onChange={() => setWeekdays((value) => toggle(value, index + 1))}
            />
            {label}
          </label>
        ))}
      </fieldset>
      <div className={styles.field}>
        <span>Ngày không phân (lễ, nghỉ bù…)</span>
        <div className={styles.actions}>
          <input
            type="date"
            aria-label="Thêm ngày không phân"
            value={excludeDraft}
            onChange={(event) => setExcludeDraft(event.target.value)}
          />
          <button
            type="button"
            className="button secondary"
            disabled={!excludeDraft || excluded.includes(excludeDraft)}
            onClick={() => {
              setExcluded((value) => [...value, excludeDraft].sort());
              setExcludeDraft("");
            }}
          >
            Thêm ngày
          </button>
        </div>
        {excluded.length > 0 && (
          <ul className={styles.chips} aria-label="Ngày không phân">
            {excluded.map((day) => (
              <li key={day}>
                {day}
                <button
                  type="button"
                  aria-label={`Bỏ ngày ${day}`}
                  onClick={() =>
                    setExcluded((value) => value.filter((item) => item !== day))
                  }
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className={styles.field}>
        <span>Nhân viên ({selected.length} đã chọn)</span>
        <input
          type="search"
          placeholder="Tìm theo tên hoặc mã"
          aria-label="Tìm nhân viên"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <div
          className={styles.employeePicker}
          role="group"
          aria-label="Chọn nhân viên"
        >
          {visibleEmployees.length === 0 && (
            <span className={styles.hint}>Không có nhân viên phù hợp.</span>
          )}
          {visibleEmployees.map((item) => {
            const key = employeeKey(item.employeeRef);
            return (
              <label key={key}>
                <input
                  type="checkbox"
                  checked={selected.includes(key)}
                  onChange={() => setSelected((value) => toggle(value, key))}
                />
                {item.fullName} · {item.employeeCode}
              </label>
            );
          })}
        </div>
      </div>
      <div className={styles.actions}>
        <button
          type="button"
          className="button secondary"
          disabled={busy !== null}
          onClick={() => void runPreview()}
        >
          {busy === "preview" ? "Đang xem trước…" : "Xem trước"}
        </button>
        <button
          type="button"
          className="button primary"
          disabled={!canApply}
          onClick={() => void runApply()}
        >
          {busy === "apply" ? "Đang phân…" : "Xác nhận phân lịch"}
        </button>
      </div>
      {/* Đầu vào đổi -> bản xem trước cũ không còn dùng được để xác nhận. */}
      {stale && (
        <p role="status" className={styles.notice} data-testid="preview-stale">
          Đầu vào đã thay đổi. Hãy bấm Xem trước lại trước khi xác nhận.
        </p>
      )}
      {message && (
        <p
          role="status"
          className={`${styles.notice} ${message.error ? styles.error : ""}`}
        >
          {message.text}
        </p>
      )}
      {preview && !stale && (
        <div data-testid="schedule-preview">
          <dl className={styles.summary}>
            <div>
              <dt>Ngày được chọn</dt>
              <dd>{preview.summary.selectedDates}</dd>
            </div>
            <div>
              <dt>Ngày loại</dt>
              <dd>{preview.summary.excludedDates}</dd>
            </div>
            <div>
              <dt>Ca sẽ tạo</dt>
              <dd>{preview.summary.toCreate}</dd>
            </div>
            <div>
              <dt>Ngày đã có ca</dt>
              <dd>{preview.summary.existing}</dd>
            </div>
            <div>
              <dt>Trùng giờ</dt>
              <dd>{preview.summary.conflicts}</dd>
            </div>
            <div>
              <dt>Kỳ đã chốt</dt>
              <dd>{preview.summary.closedPeriod}</dd>
            </div>
            <div>
              <dt>Nhân viên không hợp lệ</dt>
              <dd>{preview.summary.invalidEmployees}</dd>
            </div>
          </dl>
          {!preview.canApply && (
            <p className={`${styles.notice} ${styles.error}`}>
              Còn dòng không tạo được (trùng giờ, ngày nghỉ/lễ, kỳ đã chốt hoặc
              nhân viên không hợp lệ). Chọn ngoại lệ ngày nghỉ/lễ có lý do, loại
              ngày không phân hoặc bỏ nhân viên, rồi xem trước lại.
            </p>
          )}
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Nhân viên</th>
                  <th>Ngày</th>
                  <th>Giờ</th>
                  <th>Kết quả</th>
                </tr>
              </thead>
              <tbody>
                {preview.items.map((item) => (
                  <tr
                    key={`${employeeKey(item.employeeRef)}|${item.localStartDate}|${item.startsAt}`}
                  >
                    <td>
                      {byKey.get(employeeKey(item.employeeRef))?.fullName ??
                        "Nhân viên liên quan"}
                    </td>
                    <td>{item.localStartDate}</td>
                    <td>{shiftTimeLabel(item)}</td>
                    <td className={styles[`outcome_${item.outcome}`]}>
                      {STATUS_LABEL[item.status]}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
