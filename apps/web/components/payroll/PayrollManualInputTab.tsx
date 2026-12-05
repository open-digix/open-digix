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

import React, { useMemo, useState } from "react";
import { importManualInputsAction } from "../../lib/payroll/actions";
import {
  generateUuid,
  isValidDecimalString,
  parseApiInputPath,
  parsePayrollCsv,
  payrollCsvHeader,
} from "../../lib/payroll/format";
import { inputLabel, ruleSetLabel } from "../../lib/payroll/labels";
import type {
  PayrollInputLinePayload,
  PayrollPeriod,
  PayrollRuleSet,
  PayrollTenantMemberOption,
} from "../../lib/payroll/types";

interface PayrollManualInputTabProps {
  appId: string;
  periods: PayrollPeriod[];
  selectedPeriodId: string | null;
  ruleSets: PayrollRuleSet[];
  tenantMembers: PayrollTenantMemberOption[];
  onImported: (periodId: string) => Promise<void>;
}

interface EditableRow {
  employeeRecordId: string;
  employeeCode: string;
  fullName: string;
  membershipId: string;
  values: Record<string, string>;
}

function createEmptyRow(inputNames: readonly string[]): EditableRow {
  const values: Record<string, string> = {};
  for (const name of inputNames) {
    values[name] = "";
  }
  return {
    employeeRecordId: generateUuid(),
    employeeCode: "",
    fullName: "",
    membershipId: "",
    values,
  };
}

export default function PayrollManualInputTab({
  appId,
  periods,
  selectedPeriodId,
  ruleSets,
  tenantMembers,
  onImported,
}: PayrollManualInputTabProps) {
  const openPeriods = useMemo(
    () => periods.filter((p) => p.status === "open"),
    [periods],
  );
  const [periodId, setPeriodId] = useState<string>(
    selectedPeriodId || openPeriods[0]?.id || "",
  );
  const [ruleSetId, setRuleSetId] = useState<string>(ruleSets[0]?.id || "");
  const activeRuleSet = useMemo(
    () => ruleSets.find((r) => r.id === ruleSetId) || ruleSets[0] || null,
    [ruleSets, ruleSetId],
  );
  const inputColumns = useMemo(
    () => activeRuleSet?.inputs ?? ["base_salary", "work_days", "standard_days"],
    [activeRuleSet],
  );

  const [rows, setRows] = useState<EditableRow[]>(() => [
    createEmptyRow(inputColumns),
  ]);
  const [csvText, setCsvText] = useState("");
  const [cellErrors, setCellErrors] = useState<Record<string, string>>({});
  const [statusMsg, setStatusMsg] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const effectivePeriodId =
    periodId && periods.some((p) => p.id === periodId)
      ? periodId
      : selectedPeriodId || openPeriods[0]?.id || "";
  const selectedPeriod = periods.find((p) => p.id === effectivePeriodId);
  const isPeriodClosed = selectedPeriod?.status === "closed";

  const cellKey = (rowIndex: number, field: string) => `${rowIndex}:${field}`;

  const handleParseCsv = () => {
    setStatusMsg(null);
    const parsed = parsePayrollCsv(csvText, inputColumns);
    if (parsed.rows.length === 0) {
      setStatusMsg({ kind: "error", text: "Chưa có dữ liệu CSV hợp lệ để nhập." });
      return;
    }
    const nextRows: EditableRow[] = parsed.rows.map((r) => {
      const vals: Record<string, string> = {};
      for (const col of inputColumns) {
        vals[col] = r.values[col] ?? "";
      }
      for (const [k, v] of Object.entries(r.values)) {
        vals[k] = v;
      }
      return {
        employeeRecordId: r.employeeRecordId,
        employeeCode: r.employeeCode,
        fullName: r.fullName,
        membershipId: r.membershipId ?? "",
        values: vals,
      };
    });
    const nextErrors: Record<string, string> = {};
    for (const err of parsed.errors) {
      nextErrors[cellKey(err.rowIndex, err.field)] = err.message;
    }
    setRows(nextRows);
    setCellErrors(nextErrors);
    setStatusMsg(
      parsed.errors.length > 0
        ? {
            kind: "error",
            text: `Đã đọc ${nextRows.length} dòng nhưng có ${parsed.errors.length} ô sai định dạng.`,
          }
        : {
            kind: "success",
            text: `Đã nạp ${nextRows.length} dòng từ CSV vào bảng.`,
          },
    );
  };

  const updateRowField = (
    rowIndex: number,
    field: "employeeCode" | "fullName" | "membershipId",
    value: string,
  ) => {
    setRows((prev) =>
      prev.map((row, idx) =>
        idx === rowIndex ? { ...row, [field]: value } : row,
      ),
    );
    setCellErrors((prev) => {
      const copy = { ...prev };
      delete copy[cellKey(rowIndex, field)];
      return copy;
    });
  };

  const updateRowInput = (rowIndex: number, col: string, value: string) => {
    setRows((prev) =>
      prev.map((row, idx) =>
        idx === rowIndex
          ? { ...row, values: { ...row.values, [col]: value } }
          : row,
      ),
    );
    const key = cellKey(rowIndex, `values.${col}`);
    setCellErrors((prev) => {
      const copy = { ...prev };
      if (value.trim() !== "" && !isValidDecimalString(value)) {
        copy[key] = `Ô "${col}" phải là số thập phân hợp lệ (ví dụ: 15000000 hoặc 22.5).`;
      } else {
        delete copy[key];
      }
      return copy;
    });
  };

  const validateClientRows = (): boolean => {
    const errors: Record<string, string> = {};
    rows.forEach((row, idx) => {
      if (!row.employeeCode.trim()) {
        errors[cellKey(idx, "employeeCode")] = "Thiếu mã nhân viên.";
      }
      if (!row.fullName.trim()) {
        errors[cellKey(idx, "fullName")] = "Thiếu họ tên nhân viên.";
      }
      for (const col of inputColumns) {
        const val = (row.values[col] ?? "").trim();
        if (val !== "" && !isValidDecimalString(val)) {
          errors[cellKey(idx, `values.${col}`)] =
            `Giá trị "${val}" không phải số thập phân hợp lệ.`;
        }
      }
    });
    setCellErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || isPeriodClosed || !effectivePeriodId) return;
    setStatusMsg(null);
    if (rows.length === 0) {
      setStatusMsg({ kind: "error", text: "Cần ít nhất 1 dòng nhân viên." });
      return;
    }
    if (!validateClientRows()) {
      setStatusMsg({
        kind: "error",
        text: "Vui lòng sửa các ô đánh dấu đỏ trước khi lưu lô đầu vào.",
      });
      return;
    }

    const lines: PayrollInputLinePayload[] = rows.map((row) => {
      const cleanValues: Record<string, string> = {};
      for (const col of inputColumns) {
        const val = (row.values[col] ?? "").trim();
        if (val !== "") {
          cleanValues[col] = val;
        }
      }
      return {
        employeeRecordId: row.employeeRecordId,
        employeeCode: row.employeeCode.trim(),
        fullName: row.fullName.trim(),
        ...(row.membershipId.trim()
          ? { membershipId: row.membershipId.trim() }
          : {}),
        values: cleanValues,
      };
    });

    setIsSubmitting(true);
    try {
      const res = await importManualInputsAction(
        appId,
        effectivePeriodId,
        {
          sourceType: "manual",
          lines,
        },
        generateUuid(),
      );
      if (!res.ok) {
        const parsedPath = parseApiInputPath(res.path);
        if (parsedPath) {
          setCellErrors((prev) => ({
            ...prev,
            [cellKey(parsedPath.rowIndex, parsedPath.field)]: res.message,
          }));
        }
        setStatusMsg({ kind: "error", text: res.message });
        return;
      }
      setStatusMsg({
        kind: "success",
        text: `Đã lưu lô đầu vào thủ công (${res.data.lineCount} dòng).`,
      });
      await onImported(effectivePeriodId);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div style={{ display: "grid", gap: 16 }}>
      {statusMsg && (
        <div
          role="alert"
          className="info-banner"
          style={{
            borderColor:
              statusMsg.kind === "success"
                ? "var(--ws-success)"
                : "var(--ws-danger)",
          }}
        >
          {statusMsg.text}
        </div>
      )}

      <section className="panel" style={{ padding: 20 }}>
        <h2 style={{ margin: "0 0 12px", fontSize: 16 }}>
          Nhập dữ liệu đầu vào thủ công
        </h2>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            gap: 12,
            marginBottom: 16,
          }}
        >
          <label style={{ display: "grid", gap: 4, fontSize: 13 }}>
            <span>Kỳ lương</span>
            <select
              className="input"
              value={effectivePeriodId}
              onChange={(e) => setPeriodId(e.target.value)}
              data-testid="manual-input-period-select"
            >
              {periods.length === 0 ? (
                <option value="">Chưa có kỳ lương</option>
              ) : (
                periods.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} — {p.name}
                    {p.status === "closed" ? " (Đã chốt)" : ""}
                  </option>
                ))
              )}
            </select>
          </label>

          <label style={{ display: "grid", gap: 4, fontSize: 13 }}>
            <span>Bộ quy tắc (lấy danh sách cột đầu vào)</span>
            <select
              className="input"
              value={activeRuleSet?.id || ""}
              onChange={(e) => setRuleSetId(e.target.value)}
              data-testid="manual-input-ruleset-select"
            >
              {ruleSets.length === 0 ? (
                <option value="">Mặc định</option>
              ) : (
                ruleSets.map((r) => (
                  <option key={r.id} value={r.id}>
                    {ruleSetLabel(r)}
                  </option>
                ))
              )}
            </select>
          </label>
        </div>

        {isPeriodClosed && (
          <div className="info-banner" style={{ marginBottom: 14 }}>
            Kỳ đã chốt — không thể nhập thêm lô đầu vào mới.
          </div>
        )}

        {/* Dán CSV */}
        <div
          style={{
            padding: 12,
            borderRadius: 8,
            border: "1px solid var(--ws-border)",
            marginBottom: 16,
          }}
        >
          <label style={{ display: "grid", gap: 6, fontSize: 13 }}>
            <span>
              Dán dữ liệu từ Excel/CSV. Dòng tiêu đề: {payrollCsvHeader(inputColumns)}
            </span>
            <textarea
              className="input"
              rows={4}
              placeholder={`${payrollCsvHeader(inputColumns)}\n${["NV01", "Nguyễn Văn A (MẪU THỬ)", ...inputColumns.map(() => "")].join(",")}`}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              disabled={isPeriodClosed}
              data-testid="csv-paste-textarea"
            />
          </label>
          <div style={{ marginTop: 8 }}>
            <button
              type="button"
              className="button secondary"
              disabled={isPeriodClosed || !csvText.trim()}
              onClick={handleParseCsv}
              data-testid="btn-parse-csv"
            >
              Nạp CSV vào bảng
            </button>
          </div>
        </div>

        {/* Nhập bảng */}
        <form onSubmit={handleSubmit}>
          <div style={{ overflowX: "auto", marginBottom: 12 }}>
            <table className="data-table" style={{ width: "100%" }}>
              <thead>
                <tr>
                  <th>Mã NV *</th>
                  <th>Họ tên *</th>
                  {inputColumns.map((col) => (
                    <th key={col}>{inputLabel(col)}</th>
                  ))}
                  <th>Tài khoản</th>
                  <th>Xóa</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, idx) => (
                  <tr key={row.employeeRecordId}>
                    <td>
                      <input
                        className="input"
                        type="text"
                        value={row.employeeCode}
                        disabled={isPeriodClosed}
                        aria-label={`Mã nhân viên dòng ${idx + 1}`}
                        style={
                          cellErrors[cellKey(idx, "employeeCode")]
                            ? { borderColor: "var(--ws-danger)" }
                            : undefined
                        }
                        onChange={(e) =>
                          updateRowField(idx, "employeeCode", e.target.value)
                        }
                      />
                      {cellErrors[cellKey(idx, "employeeCode")] && (
                        <div style={{ color: "var(--ws-danger)", fontSize: 11 }}>
                          {cellErrors[cellKey(idx, "employeeCode")]}
                        </div>
                      )}
                    </td>
                    <td>
                      <input
                        className="input"
                        type="text"
                        value={row.fullName}
                        disabled={isPeriodClosed}
                        aria-label={`Họ tên dòng ${idx + 1}`}
                        style={
                          cellErrors[cellKey(idx, "fullName")]
                            ? { borderColor: "var(--ws-danger)" }
                            : undefined
                        }
                        onChange={(e) =>
                          updateRowField(idx, "fullName", e.target.value)
                        }
                      />
                      {cellErrors[cellKey(idx, "fullName")] && (
                        <div style={{ color: "var(--ws-danger)", fontSize: 11 }}>
                          {cellErrors[cellKey(idx, "fullName")]}
                        </div>
                      )}
                    </td>
                    {inputColumns.map((col) => {
                      const err = cellErrors[cellKey(idx, `values.${col}`)];
                      return (
                        <td key={col}>
                          <input
                            className="input"
                            type="text"
                            inputMode="decimal"
                            value={row.values[col] ?? ""}
                            disabled={isPeriodClosed}
                            aria-label={`${inputLabel(col)} dòng ${idx + 1}`}
                            style={
                              err
                                ? { borderColor: "var(--ws-danger)" }
                                : undefined
                            }
                            onChange={(e) =>
                              updateRowInput(idx, col, e.target.value)
                            }
                          />
                          {err && (
                            <div style={{ color: "var(--ws-danger)", fontSize: 11 }}>
                              {err}
                            </div>
                          )}
                        </td>
                      );
                    })}
                    <td>
                      <select
                        className="input"
                        value={row.membershipId}
                        disabled={isPeriodClosed || tenantMembers.length === 0}
                        aria-label={`Tài khoản dòng ${idx + 1}`}
                        onChange={(e) =>
                          updateRowField(idx, "membershipId", e.target.value)
                        }
                      >
                        <option value="">Không gắn tài khoản</option>
                        {tenantMembers.map((m) => (
                          <option key={m.membershipId} value={m.membershipId}>
                            {m.displayName}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="button secondary"
                        disabled={isPeriodClosed || rows.length <= 1}
                        onClick={() =>
                          setRows((prev) => prev.filter((_, i) => i !== idx))
                        }
                      >
                        Xóa
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="button secondary"
              disabled={isPeriodClosed}
              onClick={() =>
                setRows((prev) => [...prev, createEmptyRow(inputColumns)])
              }
              data-testid="btn-add-input-row"
            >
              + Thêm dòng
            </button>
            <button
              type="submit"
              className="button primary"
              disabled={isPeriodClosed || isSubmitting || !effectivePeriodId}
              data-testid="btn-submit-manual-inputs"
            >
              {isSubmitting ? "Đang lưu lô..." : "Lưu lô đầu vào"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
