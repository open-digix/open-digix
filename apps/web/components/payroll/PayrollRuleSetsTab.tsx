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

import { canPayroll } from "../../lib/payroll/access";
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
  formulaToLabels,
  inputLabel,
  normalizeLabel,
  PAYROLL_INPUT_CATALOG,
  ruleSetLabel,
  ruleSetLabelMap,
} from "../../lib/payroll/labels";
import {
  buildFormula,
  describeFormula,
  FORMULA_TEMPLATES,
  sanitizeAmountInput,
  templateById,
  type FormulaChoice,
  type FormulaTemplateId,
} from "../../lib/payroll/formula-templates";
import type {
  PayrollAccess,
  PayrollComponentKind,
  PayrollRuleSet,
} from "../../lib/payroll/types";

interface PayrollRuleSetsTabProps {
  appId: string;
  ruleSets: PayrollRuleSet[];
  loading: boolean;
  onRefresh: () => Promise<void>;
  /** Quyền của người đang đăng nhập; chỉ dùng để ẩn/hiện nút. */
  access?: PayrollAccess | null;
}

/**
 * Khoản lương trong form: chỉ có tên và một mẫu công thức đã chọn.
 * Mã kỹ thuật và công thức dạng mã được sinh ẩn khi lưu.
 */
interface EditorComponent extends FormulaChoice {
  name: string;
  kind: PayrollComponentKind;
  rounding: number;
}

const DEFAULT_COMPONENT: EditorComponent = {
  name: "",
  kind: "earning",
  template: "by_days",
  source: "Lương cơ bản",
  amount: "",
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
  access,
}: PayrollRuleSetsTabProps) {
  const canCreate = canPayroll(access, "rules.create");
  // Người tạo không tự duyệt được: chỉ hiện nút Duyệt cho người khác có quyền.
  const canApprove = (ruleSet: PayrollRuleSet) =>
    canPayroll(access, "rules.approve") &&
    ruleSet.createdByMembershipId !== access?.membershipId;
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
        return { ok: false, message: `Khoản lương thứ ${index + 1} chưa có tên.` };
      if (labelToCode.has(normalizeLabel(compName)))
        return {
          ok: false,
          message: `Tên "${compName}" bị trùng với một đầu vào hoặc khoản lương khác.`,
        };
      // Gốc tính chỉ được là đầu vào hoặc khoản đứng trước.
      const sourceCode = labelToCode.get(normalizeLabel(comp.source)) ?? null;
      const converted = buildFormula(comp, sourceCode, inputs, inputLabel);
      if (!converted.ok)
        return {
          ok: false,
          message: `Khoản "${compName}": ${converted.message}`,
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

  /** Đầu vào và các khoản đứng trước, dùng làm gốc tính cho khoản thứ idx. */
  const sourceOptions = (idx: number): string[] => [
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
                  <th>Các khoản</th>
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
                        {rs.status === "draft" && canApprove(rs) ? (
                          <button
                            type="button"
                            className="button primary"
                            disabled={approvingId === rs.id}
                            onClick={() => void handleApprove(rs)}
                            data-testid={`btn-approve-ruleset-${rs.code}`}
                          >
                            {approvingId === rs.id ? "Đang duyệt..." : "Duyệt"}
                          </button>
                        ) : rs.status === "draft" ? (
                          <span style={{ fontSize: 12, color: "var(--ws-muted)" }}>
                            Chờ người khác duyệt
                          </span>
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
      {canCreate && (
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
                maxLength={64}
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
                maxLength={160}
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
            <strong style={{ fontSize: 13 }}>Các khoản trên phiếu lương</strong>
            <p style={{ margin: 0, fontSize: 12, color: "var(--ws-muted)" }}>
              Mỗi dòng là một khoản tiền áp dụng cho mọi nhân viên (không nhập tên người ở đây).
              Chọn cách tính có sẵn rồi điền chỗ trống.
            </p>
            {components.map((comp, idx) => {
              const template = templateById(comp.template);
              const sources = sourceOptions(idx);
              return (
                <div
                  key={idx}
                  data-testid={`ruleset-component-${idx}`}
                  style={{ display: "grid", gap: 6, paddingBottom: 10, borderBottom: "1px solid var(--ws-line)" }}
                >
                  <div
                    style={{
                      display: "grid",
                      // Tự xuống hàng trên màn hẹp (điện thoại).
                      gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
                      gap: 8,
                      alignItems: "end",
                    }}
                  >
                    <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                      <span>Tên khoản lương *</span>
                      <input
                        className="input"
                        type="text"
                        required
                        placeholder="Ví dụ: Lương theo công"
                        maxLength={160}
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
                      <span>Cách tính *</span>
                      <select
                        className="input"
                        value={comp.template}
                        aria-label={`Cách tính khoản ${idx + 1}`}
                        onChange={(e) =>
                          updateComponent(idx, {
                            template: e.target.value as FormulaTemplateId,
                          })
                        }
                      >
                        {FORMULA_TEMPLATES.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                      <span>Tính từ</span>
                      <select
                        className="input"
                        value={sources.includes(comp.source) ? comp.source : ""}
                        disabled={!template.needsSource}
                        aria-label={`Tính từ khoản ${idx + 1}`}
                        onChange={(e) => updateComponent(idx, { source: e.target.value })}
                      >
                        <option value="">{template.needsSource ? "Chọn…" : "Không cần"}</option>
                        {sources.map((label) => (
                          <option key={label} value={label}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                      <span>{template.amountLabel ?? "Số"}</span>
                      <input
                        className="input"
                        type="text"
                        inputMode="decimal"
                        disabled={!template.amountLabel}
                        placeholder={template.amountLabel ? "Ví dụ: 1000000" : "Không cần"}
                        value={template.amountLabel ? comp.amount : ""}
                        aria-label={`${template.amountLabel ?? "Số"} khoản ${idx + 1}`}
                        maxLength={17}
                        onChange={(e) =>
                          updateComponent(idx, { amount: sanitizeAmountInput(e.target.value) })
                        }
                      />
                    </label>
                    <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                      <span>Số lẻ</span>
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
                    {components.length > 1 ? (
                      <button
                        type="button"
                        className="button secondary"
                        aria-label={`Xóa khoản lương ${idx + 1}`}
                        onClick={() =>
                          setComponents((prev) => prev.filter((_, i) => i !== idx))
                        }
                      >
                        Xóa
                      </button>
                    ) : (
                      <span />
                    )}
                  </div>
                  <div
                    style={{ fontSize: 12, color: "var(--ws-muted)", overflowWrap: "anywhere" }}
                    data-testid={`ruleset-component-preview-${idx}`}
                  >
                    {comp.name.trim() || "Khoản này"} = {describeFormula(comp, inputLabel)}
                  </div>
                </div>
              );
            })}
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
              + Thêm khoản lương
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
            Một khoản chỉ tính được từ dữ liệu đầu vào hoặc các khoản đứng trước nó.
          </p>
        </form>
      </section>
      )}
    </div>
  );
}
