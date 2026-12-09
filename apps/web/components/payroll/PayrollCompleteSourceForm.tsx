"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  completeSourceInputsAction,
  getInputBatchAction,
} from "../../lib/payroll/actions";
import { generateUuid, isValidDecimalString } from "../../lib/payroll/format";
import { inputLabel } from "../../lib/payroll/labels";
import type {
  PayrollInputBatchDetail,
  PayrollRuleSet,
} from "../../lib/payroll/types";

const MONEY_INPUTS = new Set([
  "base_salary", "allowance", "bonus", "advance", "other_deduction",
]);
const SALARY_SUGGESTIONS = [
  { label: "8 triệu", value: "8000000" },
  { label: "10 triệu", value: "10000000" },
  { label: "12 triệu", value: "12000000" },
  { label: "15 triệu", value: "15000000" },
];

function formatMoney(value: string): string {
  if (!value) return "";
  const [whole, fraction] = value.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return fraction === undefined ? grouped : `${grouped},${fraction}`;
}

function parseMoneyInput(value: string): string | null {
  const plain = value.replace(/\./g, "").replace(",", ".");
  return /^-?\d{0,18}(?:\.\d{0,6})?$/.test(plain) ? plain : null;
}

interface Props {
  appId: string;
  periodId: string;
  batchId: string;
  rule: PayrollRuleSet;
  onCancel: () => void;
  onCompleted: (batchId: string) => Promise<void>;
}

export default function PayrollCompleteSourceForm({
  appId, periodId, batchId, rule, onCancel, onCompleted,
}: Props) {
  const [batch, setBatch] = useState<PayrollInputBatchDetail | null>(null);
  const [values, setValues] = useState<Record<string, Record<string, string>>>({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  function updateValue(employeeId: string, name: string, value: string) {
    setValues((previous) => ({
      ...previous,
      [employeeId]: { ...previous[employeeId], [name]: value },
    }));
  }

  useEffect(() => {
    let cancelled = false;
    void getInputBatchAction(appId, periodId, batchId).then((result) => {
      if (cancelled) return;
      if (result.ok) setBatch(result.data);
      else setError(result.message);
    });
    return () => { cancelled = true; };
  }, [appId, periodId, batchId]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!batch || saving) return;
    const supplements = batch.lines.map((line) => {
      const fields: Record<string, string> = {};
      for (const name of rule.inputs) {
        if (!Object.hasOwn(line.values, name)) {
          fields[name] = (values[line.employeeRecordId]?.[name] ?? "").trim();
        }
      }
      return { employeeRecordId: line.employeeRecordId, values: fields };
    });
    if (supplements.some((line) =>
      Object.values(line.values).some((value) => !isValidDecimalString(value))
    )) {
      setError("Điền số hợp lệ cho mọi ô còn thiếu; không tự suy ra ngày công hoặc lương cơ bản.");
      return;
    }
    setError("");
    setSaving(true);
    try {
      const result = await completeSourceInputsAction(
        appId, periodId, { sourceBatchId: batchId, ruleSetId: rule.id, supplements },
        generateUuid(),
      );
      if (!result.ok) {
        setError(result.message);
        return;
      }
      await onCompleted(result.data.id);
    } catch {
      setError("Không thể lưu lô đã bổ sung. Vui lòng thử lại.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)}
      aria-label="Bổ sung dữ liệu từ bảng công"
      style={{ display: "grid", gap: 12, padding: 14, border: "1px solid var(--ws-border)", borderRadius: 8 }}>
      <strong>Bổ sung dữ liệu cho {rule.name}</strong>
      <p style={{ margin: 0, color: "var(--ws-muted)" }}>
        Các số liệu lấy từ bảng công được giữ nguyên. Nhập giá trị còn thiếu theo chính sách lương của bạn;
        hệ thống không mặc định số giờ mỗi ngày hay mức lương.
      </p>
      {!batch && !error && <p>Đang tải lô chấm công…</p>}
      {batch?.lines.map((line) => {
        const missing = rule.inputs.filter((name) => !Object.hasOwn(line.values, name));
        return (
          <fieldset key={line.employeeRecordId}
            style={{ display: "grid", gap: 8, border: "1px solid var(--ws-border)" }}>
            <legend>{line.employeeCode} · {line.fullName}</legend>
            <p style={{ margin: 0, color: "var(--ws-muted)" }}>
              Từ bảng công: {Object.entries(line.values).map(([key, value]) =>
                `${inputLabel(key)}: ${value}`).join(" · ")}
            </p>
            {missing.map((name) => (
              <label key={name} style={{ display: "grid", gap: 4 }}>
                <span>{inputLabel(name)} ({name})</span>
                <input className="input" type="text"
                  inputMode={MONEY_INPUTS.has(name) ? "numeric" : "decimal"} required
                  value={MONEY_INPUTS.has(name)
                    ? formatMoney(values[line.employeeRecordId]?.[name] ?? "")
                    : values[line.employeeRecordId]?.[name] ?? ""}
                  onChange={(event) => {
                    const next = MONEY_INPUTS.has(name)
                      ? parseMoneyInput(event.target.value)
                      : event.target.value;
                    if (next !== null) updateValue(line.employeeRecordId, name, next);
                  }}
                />
                {name === "work_days" && (
                  <>
                    {line.values.observed_shift_days && (
                      <span style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                        <button type="button" className="button secondary"
                          onClick={() => updateValue(
                            line.employeeRecordId, name, line.values.observed_shift_days,
                          )}>
                          Dùng {line.values.observed_shift_days} ngày có ca ghi nhận
                        </button>
                        <small style={{ color: "var(--ws-muted)" }}>
                          Gợi ý từ kỳ công đã xác nhận; kiểm tra ngày nghỉ hưởng lương trước khi dùng.
                        </small>
                      </span>
                    )}
                    <small style={{ color: "var(--ws-muted)" }}>
                      Ngày công hưởng lương theo chính sách; không lấy tổng phút chấm công chia 8.
                    </small>
                  </>
                )}
                {name === "standard_days" && (
                  <small style={{ color: "var(--ws-muted)" }}>
                    Ngày công chuẩn của kỳ theo quy định lương; không phải số ca đã xếp.
                  </small>
                )}
                {name === "base_salary" && (
                  <span style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {SALARY_SUGGESTIONS.map((suggestion) => (
                      <button key={suggestion.value} type="button" className="button secondary"
                        onClick={() => updateValue(line.employeeRecordId, name, suggestion.value)}>
                        {suggestion.label}
                      </button>
                    ))}
                    <small style={{ alignSelf: "center", color: "var(--ws-muted)" }}>
                      Mức mẫu để nhập nhanh; kiểm tra lại lương thực tế.
                    </small>
                  </span>
                )}
              </label>
            ))}
          </fieldset>
        );
      })}
      {error && <p role="alert" style={{ color: "var(--ws-danger)", margin: 0 }}>{error}</p>}
      <div style={{ display: "flex", gap: 8 }}>
        <button type="submit" className="button primary" disabled={!batch || saving}>
          {saving ? "Đang lưu..." : "Lưu lô đã bổ sung"}
        </button>
        <button type="button" className="button secondary" onClick={onCancel} disabled={saving}>Hủy</button>
      </div>
    </form>
  );
}
