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

import React, { useState } from "react";
import {
  approveRuleSetAction,
  createRuleSetAction,
  validateRuleSetAction,
} from "../../lib/payroll/actions";
import {
  formatComponentKindVi,
  generateUuid,
} from "../../lib/payroll/format";
import {
  codeFromName,
  formulaToCodes,
  formulaToLabels,
  inputLabel,
  normalizeLabel,
  PAYROLL_INPUT_CATALOG,
  ruleSetLabel,
  ruleSetLabelMap,
} from "../../lib/payroll/labels";
import type {
  PayrollComponentKind,
  PayrollRuleSet,
} from "../../lib/payroll/types";

interface PayrollRuleSetsTabProps {
  appId: string;
  ruleSets: PayrollRuleSet[];
  loading: boolean;
  onRefresh: () => Promise<void>;
}

/** Thành phần trong form: chỉ có tên; mã kỹ thuật được sinh ẩn khi lưu. */
interface EditorComponent {
  name: string;
  kind: PayrollComponentKind;
  /** Công thức viết bằng tên trong ngoặc vuông, ví dụ [Lương cơ bản] × [Ngày công thực tế]. */
  formula: string;
  rounding: number;
}

const DEFAULT_COMPONENT: EditorComponent = {
  name: "",
  kind: "earning",
  formula: "",
  rounding: 0,
};

const DEFAULT_INPUTS = ["base_salary", "work_days", "standard_days"];

type BuiltPayload =
  | {
      ok: true;
      payload: {
        code: string;
        name: string;
        inputs: string[];
        components: {
          code: string;
          name: string;
          kind: PayrollComponentKind;
          formula: string;
          rounding: number;
        }[];
      };
    }
  | { ok: false; message: string };

export default function PayrollRuleSetsTab({
  appId,
  ruleSets,
  loading,
  onRefresh,
}: PayrollRuleSetsTabProps) {
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [inputs, setInputs] = useState<string[]>(DEFAULT_INPUTS);
  const [components, setComponents] = useState<EditorComponent[]>([
    { ...DEFAULT_COMPONENT },
  ]);

  const [isValidating, setIsValidating] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const toggleInput = (inputCode: string) => {
    setInputs((prev) =>
      prev.includes(inputCode)
        ? prev.filter((c) => c !== inputCode)
        : PAYROLL_INPUT_CATALOG.map((i) => i.code).filter(
            (c) => c === inputCode || prev.includes(c),
          ),
    );
  };

  const buildPayload = (): BuiltPayload => {
    if (inputs.length === 0)
      return { ok: false, message: "Hãy chọn ít nhất một dữ liệu đầu vào." };
    const labelToCode = new Map<string, string>();
    for (const inputCode of inputs)
      labelToCode.set(normalizeLabel(inputLabel(inputCode)), inputCode);
    const taken = new Set<string>(inputs);
    const built: Extract<BuiltPayload, { ok: true }>["payload"]["components"] = [];
    for (const [index, comp] of components.entries()) {
      const compName = comp.name.trim();
      if (!compName)
        return { ok: false, message: `Thành phần ${index + 1} chưa có tên.` };
      if (labelToCode.has(normalizeLabel(compName)))
        return {
          ok: false,
          message: `Tên "${compName}" bị trùng với một đầu vào hoặc thành phần khác.`,
        };
      // Chỉ được dùng đầu vào và các thành phần đứng trước.
      const converted = formulaToCodes(comp.formula.trim(), labelToCode);
      if (!converted.ok)
        return {
          ok: false,
          message: `Thành phần "${compName}": ${converted.message}`,
        };
      const compCode = codeFromName(compName, taken);
      taken.add(compCode);
      labelToCode.set(normalizeLabel(compName), compCode);
      built.push({
        code: compCode,
        name: compName,
        kind: comp.kind,
        formula: converted.formula,
        rounding: Number(comp.rounding) || 0,
      });
    }
    return {
      ok: true,
      payload: { code: code.trim(), name: name.trim(), inputs, components: built },
    };
  };

  const handleValidate = async () => {
    if (isValidating) return;
    setFeedback(null);
    const built = buildPayload();
    if (!built.ok) {
      setFeedback({ kind: "error", text: built.message });
      return;
    }
    setIsValidating(true);
    try {
      const res = await validateRuleSetAction(appId, built.payload);
      if (!res.ok) {
        setFeedback({ kind: "error", text: res.message });
        return;
      }
      setFeedback({ kind: "success", text: "Công thức và bộ quy tắc hợp lệ." });
    } finally {
      setIsValidating(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isCreating) return;
    setFeedback(null);
    const built = buildPayload();
    if (!built.ok) {
      setFeedback({ kind: "error", text: built.message });
      return;
    }
    setIsCreating(true);
    try {
      const res = await createRuleSetAction(appId, built.payload, generateUuid());
      if (!res.ok) {
        setFeedback({ kind: "error", text: res.message });
        return;
      }
      setFeedback({
        kind: "success",
        text: `Đã tạo bộ quy tắc ${ruleSetLabel(res.data)}.`,
      });
      await onRefresh();
    } finally {
      setIsCreating(false);
    }
  };

  const handleApprove = async (ruleSet: PayrollRuleSet) => {
    if (approvingId) return;
    setFeedback(null);
    setApprovingId(ruleSet.id);
    try {
      const res = await approveRuleSetAction(appId, ruleSet.id, generateUuid());
      if (!res.ok) {
        setFeedback({ kind: "error", text: res.message });
        return;
      }
      setFeedback({
        kind: "success",
        text: `Đã duyệt bộ quy tắc ${ruleSetLabel(ruleSet)}.`,
      });
      await onRefresh();
    } finally {
      setApprovingId(null);
    }
  };

  const updateComponent = (idx: number, patch: Partial<EditorComponent>) => {
    setComponents((prev) =>
      prev.map((c, i) => (i === idx ? { ...c, ...patch } : c)),
    );
  };

  /** Tên được phép chèn vào công thức của thành phần thứ idx. */
  const insertableNames = (idx: number): string[] => [
    ...inputs.map(inputLabel),
    ...components
      .slice(0, idx)
      .map((c) => c.name.trim())
      .filter(Boolean),
  ];

  return (
    <div style={{ display: "grid", gap: 16 }}>
      {feedback && (
        <div
          role="alert"
          className="info-banner"
          style={{
            borderColor:
              feedback.kind === "success"
                ? "var(--ws-success)"
                : "var(--ws-danger)",
          }}
          data-testid="ruleset-feedback"
        >
          {feedback.text}
        </div>
      )}

      {/* Danh sách bộ quy tắc */}
      <section className="panel" style={{ padding: 20 }}>
        <h2 style={{ margin: "0 0 12px", fontSize: 16 }}>
          Danh sách bộ quy tắc ({ruleSets.length})
        </h2>
        {loading ? (
          <p style={{ margin: 0, color: "var(--ws-muted)" }}>
            Đang tải danh sách bộ quy tắc...
          </p>
        ) : ruleSets.length === 0 ? (
          <p style={{ margin: 0, color: "var(--ws-muted)" }}>
            Chưa có bộ quy tắc nào.
          </p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className="data-table" style={{ width: "100%" }}>
              <thead>
                <tr>
                  <th>Mã</th>
                  <th>Phiên bản</th>
                  <th>Tên bộ quy tắc</th>
                  <th>Đầu vào</th>
                  <th>Thành phần</th>
                  <th>Trạng thái</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {ruleSets.map((rs) => {
                  const labels = ruleSetLabelMap(rs);
                  return (
                    <tr key={rs.id}>
                      <td>
                        <strong>{rs.code}</strong>
                      </td>
                      <td>{rs.revision}</td>
                      <td>{rs.name}</td>
                      <td>{rs.inputs.map(inputLabel).join(", ")}</td>
                      <td>
                        {rs.components.map((c) => (
                          <div key={c.code} style={{ fontSize: 12 }}>
                            <strong>{c.name}</strong> ·{" "}
                            {formatComponentKindVi(c.kind)}:{" "}
                            {formulaToLabels(c.formula, labels)}
                          </div>
                        ))}
                      </td>
                      <td>
                        <span
                          className={`app-badge ${rs.status === "approved" ? "published" : "draft"}`}
                        >
                          {rs.status === "approved" ? "Đã duyệt" : "Bản nháp"}
                        </span>
                      </td>
                      <td>
                        {rs.status === "draft" ? (
                          <button
                            type="button"
                            className="button primary"
                            disabled={approvingId === rs.id}
                            onClick={() => void handleApprove(rs)}
                            data-testid={`btn-approve-ruleset-${rs.code}`}
                          >
                            {approvingId === rs.id ? "Đang duyệt..." : "Duyệt"}
                          </button>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Form tạo bộ quy tắc */}
      <section className="panel" style={{ padding: 20 }}>
        <h2 style={{ margin: "0 0 12px", fontSize: 16 }}>
          Tạo bộ quy tắc (hoặc phiên bản mới)
        </h2>
        <form onSubmit={handleCreate} style={{ display: "grid", gap: 14 }}>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
              gap: 12,
            }}
          >
            <label style={{ display: "grid", gap: 4, fontSize: 13 }}>
              <span>Mã bộ quy tắc *</span>
              <input
                className="input"
                type="text"
                required
                placeholder="LUONG-MAU-THU"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                data-testid="ruleset-code-input"
              />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 13 }}>
              <span>Tên bộ quy tắc *</span>
              <input
                className="input"
                type="text"
                required
                placeholder="Quy tắc lương MẪU THỬ"
                value={name}
                onChange={(e) => setName(e.target.value)}
                data-testid="ruleset-name-input"
              />
            </label>
          </div>

          <fieldset
            style={{ border: "1px solid var(--ws-line)", borderRadius: 8, padding: 12 }}
            data-testid="ruleset-inputs"
          >
            <legend style={{ fontSize: 13, padding: "0 4px" }}>
              Dữ liệu đầu vào cần nhập *
            </legend>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 14 }}>
              {PAYROLL_INPUT_CATALOG.map((item) => (
                <label
                  key={item.code}
                  style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13 }}
                >
                  <input
                    type="checkbox"
                    checked={inputs.includes(item.code)}
                    onChange={() => toggleInput(item.code)}
                  />
                  {item.label}
                </label>
              ))}
            </div>
          </fieldset>

          <div style={{ display: "grid", gap: 12 }}>
            <strong style={{ fontSize: 13 }}>Thành phần lương</strong>
            {components.map((comp, idx) => (
              <div
                key={idx}
                style={{ display: "grid", gap: 6, paddingBottom: 10, borderBottom: "1px solid var(--ws-line)" }}
              >
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1.2fr 0.9fr 2fr 0.7fr auto",
                    gap: 8,
                    alignItems: "end",
                  }}
                >
                  <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                    <span>Tên *</span>
                    <input
                      className="input"
                      type="text"
                      required
                      placeholder="Lương theo công"
                      value={comp.name}
                      onChange={(e) => updateComponent(idx, { name: e.target.value })}
                    />
                  </label>
                  <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                    <span>Loại *</span>
                    <select
                      className="input"
                      value={comp.kind}
                      onChange={(e) =>
                        updateComponent(idx, {
                          kind: e.target.value as PayrollComponentKind,
                        })
                      }
                    >
                      <option value="earning">Thu nhập</option>
                      <option value="deduction">Khấu trừ</option>
                      <option value="info">Thông tin</option>
                    </select>
                  </label>
                  <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                    <span>Công thức *</span>
                    <input
                      className="input"
                      type="text"
                      required
                      placeholder="[Lương cơ bản] × [Ngày công thực tế] ÷ [Ngày công chuẩn]"
                      value={comp.formula}
                      onChange={(e) => updateComponent(idx, { formula: e.target.value })}
                    />
                  </label>
                  <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                    <span>Số lẻ thập phân</span>
                    <input
                      className="input"
                      type="number"
                      min={0}
                      max={4}
                      value={comp.rounding}
                      onChange={(e) =>
                        updateComponent(idx, {
                          rounding: Math.max(0, Math.min(4, Number(e.target.value) || 0)),
                        })
                      }
                    />
                  </label>
                  <button
                    type="button"
                    className="button secondary"
                    disabled={components.length <= 1}
                    onClick={() =>
                      setComponents((prev) => prev.filter((_, i) => i !== idx))
                    }
                  >
                    Xóa
                  </button>
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, fontSize: 12 }}>
                  <span style={{ color: "var(--ws-muted)" }}>Chèn vào công thức:</span>
                  {insertableNames(idx).map((label) => (
                    <button
                      key={label}
                      type="button"
                      className="button secondary"
                      style={{ padding: "2px 8px", fontSize: 12 }}
                      onClick={() =>
                        updateComponent(idx, {
                          formula: `${comp.formula}${comp.formula && !comp.formula.endsWith(" ") ? " " : ""}[${label}]`,
                        })
                      }
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="button secondary"
              onClick={() =>
                setComponents((prev) => [...prev, { ...DEFAULT_COMPONENT }])
              }
              data-testid="btn-add-component"
            >
              + Thêm thành phần
            </button>
            <button
              type="button"
              className="button secondary"
              disabled={isValidating}
              onClick={() => void handleValidate()}
              data-testid="btn-validate-ruleset"
            >
              {isValidating ? "Đang kiểm tra..." : "Kiểm tra"}
            </button>
            <button
              type="submit"
              className="button primary"
              disabled={isCreating}
              data-testid="btn-create-ruleset"
            >
              {isCreating ? "Đang lưu..." : "Lưu bộ quy tắc"}
            </button>
          </div>

          <p style={{ margin: 0, fontSize: 12, color: "var(--ws-muted)" }}>
            Công thức viết bằng tên trong ngoặc vuông, dùng được + − × ÷, ngoặc, min, max, round.
            Một thành phần chỉ dùng được đầu vào và các thành phần đứng trước nó.
          </p>
        </form>
      </section>
    </div>
  );
}
