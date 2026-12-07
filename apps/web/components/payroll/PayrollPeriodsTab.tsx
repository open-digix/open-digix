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
import { ruleSetLabel } from "../../lib/payroll/labels";
import React, { useEffect, useRef, useState } from "react";
import {
  computePayrollRunAction,
  createPeriodAction,
  syncPeriodInputsAction,
} from "../../lib/payroll/actions";
import {
  formatIsoDateVi,
  formatRunStatusVi,
  formatSourceTypeVi,
  formatVndAmount,
  generateUuid,
  maskPeriodCode,
  periodFromCode,
} from "../../lib/payroll/format";
import type {
  PayrollAccess,
  PayrollPeriod,
  PayrollPeriodDetail,
  PayrollRuleSet,
} from "../../lib/payroll/types";

interface PayrollPeriodsTabProps {
  appId: string;
  periods: PayrollPeriod[];
  selectedPeriodId: string | null;
  periodDetail: PayrollPeriodDetail | null;
  loadingPeriods: boolean;
  loadingDetail: boolean;
  approvedRuleSets: PayrollRuleSet[];
  onSelectPeriod: (periodId: string) => void;
  onRefreshPeriods: (selectId?: string) => Promise<void>;
  onRefreshDetail: () => Promise<void>;
  onOpenManualInput: (periodId: string) => void;
  onOpenRunDetail: (runId: string) => void;
  onConflict?: () => void;
  /** Quyền của người đang đăng nhập; chỉ dùng để ẩn/hiện nút. */
  access?: PayrollAccess | null;
}

export default function PayrollPeriodsTab({
  appId,
  periods,
  selectedPeriodId,
  periodDetail,
  loadingPeriods,
  loadingDetail,
  approvedRuleSets,
  onSelectPeriod,
  onRefreshPeriods,
  onRefreshDetail,
  onOpenManualInput,
  onOpenRunDetail,
  access,
}: PayrollPeriodsTabProps) {
  const canCreatePeriod = canPayroll(access, "periods.create");
  const canImport = canPayroll(access, "inputs.import");
  const canCompute = canPayroll(access, "runs.compute");
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);

  // Chỉ format NĂM-THÁNG và chặn tháng < 1 (00) hoặc > 12 (13..99).
  const handleCodeChange = (raw: string) => {
    const next = maskPeriodCode(raw);
    const twoDigitMonth = /^\d{4}-(\d{2})$/.exec(next);
    if (twoDigitMonth) {
      const monthNum = Number(twoDigitMonth[1]);
      if (monthNum < 1 || monthNum > 12) {
        setCodeError("Tháng phải từ 01 đến 12.");
        return;
      }
    }
    setCode(next);
    setCodeError(null);
  };
  const [isCreating, setIsCreating] = useState(false);

  const [isSyncing, setIsSyncing] = useState(false);
  const [isComputing, setIsComputing] = useState(false);
  const [selectedRuleSetId, setSelectedRuleSetId] = useState("");
  const [selectedBatchId, setSelectedBatchId] = useState("");

  const [notice, setNotice] = useState<{
    kind: "success" | "error" | "conflict";
    text: string;
  } | null>(null);

  const isClosed = periodDetail?.status === "closed";
  const autoSyncedPeriodIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (
      !periodDetail ||
      periodDetail.status !== "open" ||
      !canImport ||
      periodDetail.inputBatches.length > 0 ||
      autoSyncedPeriodIdsRef.current.has(periodDetail.id)
    ) {
      return;
    }
    autoSyncedPeriodIdsRef.current.add(periodDetail.id);
    let active = true;
    void (async () => {
      try {
        const res = await syncPeriodInputsAction(
          appId,
          periodDetail.id,
          generateUuid(),
        );
        if (!active || !res?.ok) return;
        setNotice({
          kind: "success",
          text: `Đã tự động phát hiện và đồng bộ dữ liệu từ Chấm công/Nhân sự (${res.data.lineCount} dòng).`,
        });
        await onRefreshDetail();
      } catch {
        // Không báo lỗi nếu nguồn bên ngoài (Chấm công/Nhân sự) chưa được kết nối hoặc chưa chốt.
      }
    })();
    return () => {
      active = false;
    };
  }, [appId, canImport, onRefreshDetail, periodDetail]);

  const handleCreatePeriod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isCreating) return;
    setNotice(null);
    if (!periodFromCode(code)) {
      setCodeError("Mã kỳ phải theo dạng NĂM-THÁNG (tháng từ 01 đến 12), ví dụ 2026-11.");
      return;
    }
    setIsCreating(true);
    try {
      const res = await createPeriodAction(
        appId,
        {
          code: code.trim(),
          name: name.trim(),
          startDate: startDate.trim(),
          endDate: endDate.trim(),
        },
        generateUuid(),
      );
      if (!res.ok) {
        setNotice({
          kind: res.code === "VERSION_CONFLICT" ? "conflict" : "error",
          text: res.message,
        });
        return;
      }
      setCode("");
      setName("");
      setStartDate("");
      setEndDate("");
      setShowCreateForm(false);
      setNotice({ kind: "success", text: `Đã tạo kỳ lương ${res.data.code}.` });
      await onRefreshPeriods(res.data.id);
    } finally {
      setIsCreating(false);
    }
  };

  const handleSyncSources = async () => {
    if (!periodDetail || isClosed || isSyncing) return;
    setNotice(null);
    setIsSyncing(true);
    try {
      const res = await syncPeriodInputsAction(
        appId,
        periodDetail.id,
        generateUuid(),
      );
      if (!res.ok) {
        setNotice({
          kind: res.code === "VERSION_CONFLICT" ? "conflict" : "error",
          text: res.message,
        });
        return;
      }
      setNotice({
        kind: "success",
        text: `Đã đồng bộ lô đầu vào (${res.data.lineCount} dòng).`,
      });
      await onRefreshDetail();
    } finally {
      setIsSyncing(false);
    }
  };

  const handleCompute = async () => {
    if (!periodDetail || isClosed || isComputing) return;
    const ruleSetId = selectedRuleSetId || approvedRuleSets[0]?.id || "";
    const inputBatchId =
      selectedBatchId || periodDetail.inputBatches[0]?.id || "";
    if (!ruleSetId) {
      setNotice({
        kind: "error",
        text: "Cần có ít nhất một bộ quy tắc đã duyệt trước khi tính lương.",
      });
      return;
    }
    if (!inputBatchId) {
      setNotice({
        kind: "error",
        text: "Cần nhập ít nhất một lô đầu vào trước khi tính lương.",
      });
      return;
    }
    setNotice(null);
    setIsComputing(true);
    try {
      const res = await computePayrollRunAction(
        appId,
        periodDetail.id,
        { ruleSetId, inputBatchId },
        generateUuid(),
      );
      if (!res.ok) {
        setNotice({
          kind: res.code === "VERSION_CONFLICT" ? "conflict" : "error",
          text: res.message,
        });
        return;
      }
      setNotice({
        kind: "success",
        text: `Đã tính lương lần #${res.data.runNo}.`,
      });
      await onRefreshDetail();
      onOpenRunDetail(res.data.id);
    } finally {
      setIsComputing(false);
    }
  };

  return (
    <div style={{ display: "grid", gap: 16 }}>
      {notice && (
        <div
          role="alert"
          className="info-banner"
          style={{
            borderColor:
              notice.kind === "success"
                ? "var(--ws-success)"
                : "var(--ws-danger)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
          }}
        >
          <span>{notice.text}</span>
          {notice.kind === "conflict" && (
            <button
              type="button"
              className="button secondary"
              onClick={() => {
                setNotice(null);
                void onRefreshPeriods(selectedPeriodId ?? undefined);
                void onRefreshDetail();
              }}
            >
              Tải lại
            </button>
          )}
        </div>
      )}

      {/* Danh sách kỳ lương */}
      <section className="panel" style={{ padding: 20 }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            flexWrap: "wrap",
            marginBottom: 14,
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontSize: 16 }}>Danh sách kỳ lương</h2>
            <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--ws-muted)" }}>
              Chọn một kỳ để xem lô đầu vào và các lần tính lương.
            </p>
          </div>
          {canCreatePeriod && (
            <button
              type="button"
              className="button primary"
              onClick={() => setShowCreateForm((v) => !v)}
              data-testid="btn-toggle-create-period"
            >
              {showCreateForm ? "Đóng biểu mẫu" : "Tạo kỳ"}
            </button>
          )}
        </div>

        {showCreateForm && canCreatePeriod && (
          <form
            onSubmit={handleCreatePeriod}
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
              alignItems: "end",
              gap: 12,
              padding: 14,
              borderRadius: 8,
              border: "1px solid var(--ws-border)",
              marginBottom: 16,
            }}
            data-testid="form-create-period"
          >
            <label style={{ display: "grid", gap: 4, fontSize: 13 }}>
              <span>Mã kỳ *</span>
              <input
                className="input"
                type="text"
                required
                placeholder="2026-12"
                inputMode="numeric"
                maxLength={7}
                value={code}
                onChange={(e) => handleCodeChange(e.target.value)}
                data-testid="input-period-code"
              />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 13 }}>
              <span>Tên kỳ *</span>
              <input
                className="input"
                type="text"
                required
                placeholder="Ví dụ: Kỳ lương tháng 12/2026"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 13 }}>
              <span>Từ ngày *</span>
              <input
                className="input"
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 13 }}>
              <span>Đến ngày *</span>
              <input
                className="input"
                type="date"
                required
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </label>
            <div style={{ display: "flex", alignItems: "end", gap: 8 }}>
              <button
                type="submit"
                className="button primary"
                disabled={isCreating}
              >
                {isCreating ? "Đang tạo..." : "Tạo kỳ lương"}
              </button>
            </div>
            {codeError && (
              <div
                style={{
                  gridColumn: "1 / -1",
                  color: "var(--ws-danger)",
                  fontSize: 12,
                }}
              >
                {codeError}
              </div>
            )}
          </form>
        )}

        {loadingPeriods ? (
          <p style={{ color: "var(--ws-muted)", margin: 0 }}>
            Đang tải danh sách kỳ lương...
          </p>
        ) : periods.length === 0 ? (
          <p style={{ color: "var(--ws-muted)", margin: 0 }}>
            Chưa có kỳ lương nào.
            {canCreatePeriod ? " Bấm \"Tạo kỳ\" để bắt đầu." : ""}
          </p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className="data-table" style={{ width: "100%" }}>
              <thead>
                <tr>
                  <th>Mã kỳ</th>
                  <th>Tên kỳ</th>
                  <th>Thời gian</th>
                  <th>Trạng thái</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {periods.map((p) => {
                  const isSelected = p.id === selectedPeriodId;
                  return (
                    <tr
                      key={p.id}
                      style={
                        isSelected
                          ? { background: "var(--ws-bg-soft)" }
                          : undefined
                      }
                    >
                      <td>
                        <strong>{p.code}</strong>
                      </td>
                      <td>{p.name}</td>
                      <td>
                        {formatIsoDateVi(p.startDate)} → {formatIsoDateVi(p.endDate)}
                      </td>
                      <td>
                        <span
                          className={`app-badge ${p.status === "closed" ? "published" : "draft"}`}
                        >
                          {p.status === "closed" ? "Kỳ đã chốt" : "Đang mở"}
                        </span>
                      </td>
                      <td>
                        <button
                          type="button"
                          className={`button ${isSelected ? "primary" : "secondary"}`}
                          onClick={() => onSelectPeriod(p.id)}
                        >
                          {isSelected ? "Đang xem" : "Xem chi tiết"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Chi tiết kỳ lương đang chọn */}
      {selectedPeriodId && (
        <section className="panel" style={{ padding: 20 }}>
          {loadingDetail || !periodDetail ? (
            <p style={{ color: "var(--ws-muted)", margin: 0 }}>
              Đang tải chi tiết kỳ lương...
            </p>
          ) : (
            <div style={{ display: "grid", gap: 20 }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: 12,
                }}
              >
                <div>
                  <h2 style={{ margin: 0, fontSize: 16 }}>
                    Chi tiết kỳ: {periodDetail.code} — {periodDetail.name}
                  </h2>
                  <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--ws-muted)" }}>
                    {formatIsoDateVi(periodDetail.startDate)} →{" "}
                    {formatIsoDateVi(periodDetail.endDate)}
                  </p>
                </div>
                {isClosed && (
                  <span
                    className="app-badge published"
                    data-testid="period-closed-badge"
                  >
                    Kỳ đã chốt
                  </span>
                )}
              </div>

              {/* Các lô đầu vào */}
              <div>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: 8,
                    marginBottom: 10,
                  }}
                >
                  <h3 style={{ margin: 0, fontSize: 14 }}>
                    Các lô đầu vào ({periodDetail.inputBatches.length})
                  </h3>
                  {canImport && (
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="button primary"
                      disabled={isClosed}
                      onClick={() => onOpenManualInput(periodDetail.id)}
                      data-testid="btn-open-manual-input"
                    >
                      Nhập thủ công
                    </button>
                    <button
                      type="button"
                      className="button secondary"
                      disabled={isClosed || isSyncing}
                      onClick={() => void handleSyncSources()}
                      data-testid="btn-sync-sources"
                    >
                      {isSyncing
                        ? "Đang lấy dữ liệu..."
                        : "Lấy từ Chấm công/Nhân sự"}
                    </button>
                  </div>
                  )}
                </div>

                {periodDetail.inputBatches.length === 0 ? (
                  <p style={{ color: "var(--ws-muted)", fontSize: 13, margin: 0 }}>
                    Chưa có lô đầu vào nào trong kỳ này.
                  </p>
                ) : (
                  <div style={{ overflowX: "auto" }}>
                    <table className="data-table" style={{ width: "100%" }}>
                      <thead>
                        <tr>
                          <th>Nguồn</th>
                          <th>Số dòng</th>
                          <th>Thời điểm</th>
                        </tr>
                      </thead>
                      <tbody>
                        {periodDetail.inputBatches.map((b) => (
                          <tr key={b.id}>
                            <td>{formatSourceTypeVi(b.sourceType)}</td>
                            <td>{b.lineCount}</td>
                            <td>
                              {new Date(b.createdAt).toLocaleString("vi-VN")}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {canCompute && (
                <>
              {/* Khối Tính lương */}
              <div
                style={{
                  padding: 14,
                  borderRadius: 8,
                  border: "1px solid var(--ws-border)",
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                  gap: 12,
                  alignItems: "end",
                }}
              >
                <label style={{ display: "grid", gap: 4, fontSize: 13 }}>
                  <span>Bộ quy tắc đã duyệt</span>
                  <select
                    className="input"
                    disabled={isClosed}
                    value={selectedRuleSetId || approvedRuleSets[0]?.id || ""}
                    onChange={(e) => setSelectedRuleSetId(e.target.value)}
                    data-testid="select-compute-ruleset"
                  >
                    {approvedRuleSets.length === 0 ? (
                      <option value="">Chưa có bộ quy tắc đã duyệt</option>
                    ) : (
                      approvedRuleSets.map((r) => (
                        <option key={r.id} value={r.id}>
                          {ruleSetLabel(r)}
                        </option>
                      ))
                    )}
                  </select>
                </label>

                <label style={{ display: "grid", gap: 4, fontSize: 13 }}>
                  <span>Lô đầu vào</span>
                  <select
                    className="input"
                    disabled={isClosed}
                    value={
                      selectedBatchId || periodDetail.inputBatches[0]?.id || ""
                    }
                    onChange={(e) => setSelectedBatchId(e.target.value)}
                    data-testid="select-compute-batch"
                  >
                    {periodDetail.inputBatches.length === 0 ? (
                      <option value="">Chưa có lô đầu vào</option>
                    ) : (
                      periodDetail.inputBatches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {formatSourceTypeVi(b.sourceType)} · {b.lineCount} dòng ·{" "}
                          {new Date(b.createdAt).toLocaleString("vi-VN")}
                        </option>
                      ))
                    )}
                  </select>
                </label>

                <div>
                  <button
                    type="button"
                    className="button primary"
                    disabled={
                      isClosed ||
                      isComputing ||
                      approvedRuleSets.length === 0 ||
                      periodDetail.inputBatches.length === 0
                    }
                    onClick={() => void handleCompute()}
                    data-testid="btn-compute-payroll"
                  >
                    {isComputing ? "Đang tính..." : "Tính lương"}
                  </button>
                </div>
              </div>
                </>
              )}

              {/* Danh sách lần tính */}
              <div>
                <h3 style={{ margin: "0 0 10px", fontSize: 14 }}>
                  Danh sách lần tính ({periodDetail.runs.length})
                </h3>
                {periodDetail.runs.length === 0 ? (
                  <p style={{ color: "var(--ws-muted)", fontSize: 13, margin: 0 }}>
                    Chưa có lần tính lương nào trong kỳ này.
                  </p>
                ) : (
                  <div style={{ overflowX: "auto" }}>
                    <table className="data-table" style={{ width: "100%" }}>
                      <thead>
                        <tr>
                          <th>Lần tính</th>
                          <th>Trạng thái</th>
                          <th>Tổng thu nhập</th>
                          <th>Khấu trừ</th>
                          <th>Thực lĩnh</th>
                          <th>Dòng bị chặn</th>
                          <th>Thao tác</th>
                        </tr>
                      </thead>
                      <tbody>
                        {periodDetail.runs.map((run) => (
                          <tr key={run.id}>
                            <td>
                              <strong>#{run.runNo}</strong>
                            </td>
                            <td>{formatRunStatusVi(run.status)}</td>
                            <td>{formatVndAmount(run.totalGross)}</td>
                            <td>{formatVndAmount(run.totalDeductions)}</td>
                            <td>
                              <strong>{formatVndAmount(run.totalNet)}</strong>
                            </td>
                            <td>
                              {run.blockedCount > 0 ? (
                                <span style={{ color: "var(--ws-danger)", fontWeight: 600 }}>
                                  {run.blockedCount}
                                </span>
                              ) : (
                                "0"
                              )}
                            </td>
                            <td>
                              <button
                                type="button"
                                className="button secondary"
                                onClick={() => onOpenRunDetail(run.id)}
                              >
                                Xem chi tiết
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
