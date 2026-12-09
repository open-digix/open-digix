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
import React, { useEffect, useState } from "react";
import WorkspaceLoadingSkeleton from "../workspace/WorkspaceLoadingSkeleton";
import PayrollCreatePeriodForm from "./PayrollCreatePeriodForm";
import PayrollCompleteSourceForm from "./PayrollCompleteSourceForm";
import {
  computePayrollRunAction,
  getInputBatchAction,
  syncPeriodInputsAction,
} from "../../lib/payroll/actions";
import {
  formatIsoDateVi,
  formatRunStatusVi,
  formatSourceTypeVi,
  formatVndAmount,
  generateUuid,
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

  const [isSyncing, setIsSyncing] = useState(false);
  const [isComputing, setIsComputing] = useState(false);
  const [selectedRuleSetId, setSelectedRuleSetId] = useState("");
  const [selectedBatchId, setSelectedBatchId] = useState("");
  const [completing, setCompleting] = useState(false);
  const [batchInputs, setBatchInputs] = useState<{
    batchId: string;
    keys: string[] | null;
    error: string | null;
  } | null>(null);

  const [notice, setNotice] = useState<{
    kind: "success" | "error" | "conflict";
    text: string;
  } | null>(null);

  const isClosed = periodDetail?.status === "closed";
  const detailPeriodId = periodDetail?.id;
  const inputBatchId =
    periodDetail?.inputBatches.find((batch) => batch.id === selectedBatchId)
      ?.id ??
    periodDetail?.inputBatches[0]?.id ??
    "";
  const inputKeys =
    batchInputs?.batchId === inputBatchId ? batchInputs.keys : null;
  const compatibleRules =
    inputKeys === null
      ? []
      : approvedRuleSets.filter((rule) =>
          rule.inputs.every((input) => inputKeys.includes(input)),
        );
  const ruleSetId =
    approvedRuleSets.find((rule) => rule.id === selectedRuleSetId)?.id ??
    compatibleRules[0]?.id ??
    approvedRuleSets[0]?.id ??
    "";
  const selectedRule = approvedRuleSets.find((rule) => rule.id === ruleSetId);
  const missingInputs =
    inputKeys === null
      ? []
      : (selectedRule?.inputs ?? []).filter(
          (input) => !inputKeys.includes(input),
        );
  const selectedBatch = periodDetail?.inputBatches.find((batch) => batch.id === inputBatchId);

  useEffect(() => {
    if (!detailPeriodId || !inputBatchId || !canCompute) return;
    let cancelled = false;
    void getInputBatchAction(appId, detailPeriodId, inputBatchId).then(
      (result) => {
        if (cancelled) return;
        if (!result.ok) {
          setBatchInputs({
            batchId: inputBatchId,
            keys: null,
            error: result.message,
          });
          return;
        }
        const [first, ...rest] = result.data.lines;
        const keys = first
          ? Object.keys(first.values).filter((key) =>
              rest.every((line) => Object.hasOwn(line.values, key)),
            )
          : [];
        setBatchInputs({ batchId: inputBatchId, keys, error: null });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [appId, detailPeriodId, inputBatchId, canCompute]);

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
    } catch {
      setNotice({
        kind: "error",
        text: "Không thể lấy dữ liệu nguồn. Vui lòng thử lại hoặc nhập thủ công.",
      });
    } finally {
      setIsSyncing(false);
    }
  };

  const handleCompute = async () => {
    if (!periodDetail || isClosed || isComputing) return;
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
    if (inputKeys === null || missingInputs.length > 0) {
      setNotice({
        kind: "error",
        text:
          inputKeys === null
            ? "Chưa kiểm tra được dữ liệu của lô đầu vào."
            : `Lô đầu vào thiếu: ${missingInputs.join(", ")}. Hãy chọn bộ quy tắc phù hợp.`,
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
            <p
              style={{
                margin: "4px 0 0",
                fontSize: 13,
                color: "var(--ws-muted)",
              }}
            >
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
          <PayrollCreatePeriodForm
            appId={appId}
            onNotice={setNotice}
            onCreated={async (createdId) => {
              setShowCreateForm(false);
              await onRefreshPeriods(createdId);
            }}
          />
        )}

        {loadingPeriods ? (
          <WorkspaceLoadingSkeleton
            label="Đang tải danh sách kỳ lương"
            fullPage={false}
            variant="table"
          />
        ) : periods.length === 0 ? (
          <p style={{ color: "var(--ws-muted)", margin: 0 }}>
            Chưa có kỳ lương nào.
            {canCreatePeriod ? ' Bấm "Tạo kỳ" để bắt đầu.' : ""}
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
                        {formatIsoDateVi(p.startDate)} →{" "}
                        {formatIsoDateVi(p.endDate)}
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
            <WorkspaceLoadingSkeleton
              label="Đang tải chi tiết kỳ lương"
              fullPage={false}
              variant="table"
              rows={3}
            />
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
                  <p
                    style={{
                      margin: "4px 0 0",
                      fontSize: 13,
                      color: "var(--ws-muted)",
                    }}
                  >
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
                  <p
                    style={{
                      color: "var(--ws-muted)",
                      fontSize: 13,
                      margin: 0,
                    }}
                  >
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
                            <td>
                              {b.sourceRef?.startsWith("completed-from:")
                                ? "Bổ sung từ Chấm công"
                                : formatSourceTypeVi(b.sourceType)}
                            </td>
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
                      gridTemplateColumns:
                        "repeat(auto-fit, minmax(220px, 1fr))",
                      gap: 12,
                      alignItems: "end",
                    }}
                  >
                    <label style={{ display: "grid", gap: 4, fontSize: 13 }}>
                      <span>Bộ quy tắc đã duyệt</span>
                      <select
                        className="input"
                        disabled={isClosed}
                        value={ruleSetId}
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
                        value={inputBatchId}
                        onChange={(e) => {
                          setSelectedBatchId(e.target.value);
                          setSelectedRuleSetId("");
                          setCompleting(false);
                        }}
                        data-testid="select-compute-batch"
                      >
                        {periodDetail.inputBatches.length === 0 ? (
                          <option value="">Chưa có lô đầu vào</option>
                        ) : (
                          periodDetail.inputBatches.map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.sourceRef?.startsWith("completed-from:")
                                ? "Bổ sung từ Chấm công"
                                : formatSourceTypeVi(b.sourceType)} · {b.lineCount}{" "}
                              dòng ·{" "}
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
                          inputKeys === null ||
                          missingInputs.length > 0 ||
                          approvedRuleSets.length === 0 ||
                          periodDetail.inputBatches.length === 0
                        }
                        onClick={() => void handleCompute()}
                        data-testid="btn-compute-payroll"
                      >
                        {isComputing ? "Đang tính..." : "Tính lương"}
                      </button>
                    </div>
                    {batchInputs?.batchId === inputBatchId &&
                      batchInputs.error && (
                        <p
                          role="alert"
                          style={{ margin: 0, color: "var(--ws-danger)" }}
                        >
                          {batchInputs.error}
                        </p>
                      )}
                    {missingInputs.length > 0 && (
                      <p
                        role="alert"
                        style={{ margin: 0, color: "var(--ws-danger)" }}
                      >
                        Lô đầu vào thiếu {missingInputs.join(", ")}.
                        {selectedBatch?.sourceType === "attendance_snapshot" && canImport
                          ? " Bổ sung các giá trị này để tính lương."
                          : " Chọn lô hoặc bộ quy tắc phù hợp."}
                      </p>
                    )}
                  </div>
                  {canImport && !isClosed && selectedBatch?.sourceType === "attendance_snapshot" &&
                    missingInputs.length > 0 && selectedRule && (
                      completing ? (
                        <PayrollCompleteSourceForm
                          key={`${periodDetail.id}:${inputBatchId}:${ruleSetId}`}
                          appId={appId}
                          periodId={periodDetail.id}
                          batchId={inputBatchId}
                          rule={selectedRule}
                          onCancel={() => setCompleting(false)}
                          onCompleted={async (newBatchId) => {
                            setCompleting(false);
                            setSelectedBatchId(newBatchId);
                            setNotice({ kind: "success", text: "Đã tạo lô đủ dữ liệu từ bảng công. Kiểm tra rồi bấm Tính lương." });
                            await onRefreshDetail();
                          }}
                        />
                      ) : (
                        <button type="button" className="button secondary"
                          onClick={() => setCompleting(true)}>
                          Bổ sung dữ liệu từ bảng công
                        </button>
                      )
                    )}
                </>
              )}

              {/* Danh sách lần tính */}
              <div>
                <h3 style={{ margin: "0 0 10px", fontSize: 14 }}>
                  Danh sách lần tính ({periodDetail.runs.length})
                </h3>
                {periodDetail.runs.length === 0 ? (
                  <p
                    style={{
                      color: "var(--ws-muted)",
                      fontSize: 13,
                      margin: 0,
                    }}
                  >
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
                                <span
                                  style={{
                                    color: "var(--ws-danger)",
                                    fontWeight: 600,
                                  }}
                                >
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
