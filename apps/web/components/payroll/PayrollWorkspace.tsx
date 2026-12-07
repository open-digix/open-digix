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

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { canPayroll, type PayrollPermission } from "../../lib/payroll/access";
import { payrollHref, type PayrollTabKey } from "../../lib/payroll/navigation";
import {
  getPayrollAccessAction,
  getPayrollRunAction,
  getPeriodDetailAction,
  listMyPayslipsAction,
  listPayrollTenantMembersAction,
  listPeriodsAction,
  listRuleSetsAction,
} from "../../lib/payroll/actions";
import { PAYROLL_DEMO_NOTICE } from "../../lib/payroll/format";
import type {
  PayrollAccess,
  PayrollPayslip,
  PayrollPeriod,
  PayrollPeriodDetail,
  PayrollRuleSet,
  PayrollRunDetail,
  PayrollTenantMemberOption,
} from "../../lib/payroll/types";
import PayrollManualInputTab from "./PayrollManualInputTab";
import PayrollMyPayslipsTab from "./PayrollMyPayslipsTab";
import PayrollPeriodsTab from "./PayrollPeriodsTab";
import PayrollRuleSetsTab from "./PayrollRuleSetsTab";
import PayrollRunDetailTab from "./PayrollRunDetailTab";

/** Mỗi tab chỉ hiện với người có quyền đọc tương ứng. */
const TABS: ReadonlyArray<{
  key: PayrollTabKey;
  label: string;
  permission: PayrollPermission;
}> = [
  { key: "periods", label: "Kỳ lương", permission: "periods.read" },
  { key: "manual_input", label: "Nhập thủ công", permission: "inputs.import" },
  { key: "rule_sets", label: "Bộ quy tắc", permission: "rules.read" },
  { key: "my_payslips", label: "Phiếu của tôi", permission: "payslips.read" },
];

export interface PayrollWorkspaceProps {
  appId: string;
  appName: string;
  hasPayrollFeature: boolean;
  initialTab?: string;
  initialPeriodId?: string;
  initialRunId?: string;
}

const VALID_TABS = new Set<PayrollTabKey>([
  "periods",
  "manual_input",
  "run_detail",
  "rule_sets",
  "my_payslips",
]);

export default function PayrollWorkspace({
  appId,
  appName,
  hasPayrollFeature,
  initialTab,
  initialPeriodId,
  initialRunId,
}: PayrollWorkspaceProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<PayrollTabKey>(
    initialTab && VALID_TABS.has(initialTab as PayrollTabKey)
      ? (initialTab as PayrollTabKey)
      : "periods",
  );
  const [access, setAccess] = useState<PayrollAccess | null>(null);

  const [periods, setPeriods] = useState<PayrollPeriod[]>([]);
  const [loadingPeriods, setLoadingPeriods] = useState(true);
  const [selectedPeriodId, setSelectedPeriodId] = useState<string | null>(null);
  const [periodDetail, setPeriodDetail] = useState<PayrollPeriodDetail | null>(
    null,
  );
  const [loadingPeriodDetail, setLoadingPeriodDetail] = useState(false);

  const [ruleSets, setRuleSets] = useState<PayrollRuleSet[]>([]);
  const [loadingRuleSets, setLoadingRuleSets] = useState(true);

  const [runDetail, setRunDetail] = useState<PayrollRunDetail | null>(null);
  const [runIdInput, setRunIdInput] = useState(initialRunId ?? "");
  const [loadingRunDetail, setLoadingRunDetail] = useState(false);

  const [payslips, setPayslips] = useState<PayrollPayslip[]>([]);
  const [loadingPayslips, setLoadingPayslips] = useState(true);
  const [payslipsError, setPayslipsError] = useState<string | null>(null);

  const [tenantMembers, setTenantMembers] = useState<
    PayrollTenantMemberOption[]
  >([]);

  const [globalError, setGlobalError] = useState<{
    status: number;
    message: string;
  } | null>(null);
  const [runError, setRunError] = useState<string | null>(null);

  const approvedRuleSets = useMemo(
    () => ruleSets.filter((r) => r.status === "approved"),
    [ruleSets],
  );

  const navigate = useCallback(
    (tab: PayrollTabKey, periodId?: string | null, runId?: string | null) => {
      router.push(payrollHref(appId, tab, periodId, runId));
      setActiveTab(tab);
    },
    [appId, router],
  );

  const loadPeriodDetail = useCallback(
    async (periodId: string) => {
      setLoadingPeriodDetail(true);
      try {
        const res = await getPeriodDetailAction(appId, periodId);
        if (res.ok) {
          setPeriodDetail(res.data);
        } else if (res.status === 404) {
          setGlobalError({ status: 404, message: res.message });
        }
      } finally {
        setLoadingPeriodDetail(false);
      }
    },
    [appId],
  );

  const loadPeriods = useCallback(
    async (preferPeriodId?: string) => {
      setLoadingPeriods(true);
      try {
        const res = await listPeriodsAction(appId);
        if (res.ok) {
          setPeriods(res.data);
          const nextId =
            preferPeriodId ||
            (selectedPeriodId &&
            res.data.some((p) => p.id === selectedPeriodId)
              ? selectedPeriodId
              : res.data[0]?.id ?? null);
          setSelectedPeriodId(nextId);
          if (nextId) {
            await loadPeriodDetail(nextId);
          } else {
            setPeriodDetail(null);
          }
        } else if (res.status === 404) {
          setGlobalError({ status: 404, message: res.message });
        } else if (res.status === 403) {
          // Nhân viên thường không có quyền periods.read → chuyển sang Phiếu của tôi
          setPeriods([]);
          setActiveTab((prev) => (prev === "periods" ? "my_payslips" : prev));
        }
      } finally {
        setLoadingPeriods(false);
      }
    },
    [appId, selectedPeriodId, loadPeriodDetail],
  );

  const loadRuleSets = useCallback(async () => {
    setLoadingRuleSets(true);
    try {
      const res = await listRuleSetsAction(appId);
      if (res.ok) {
        setRuleSets(res.data);
      } else if (res.status === 404) {
        setGlobalError({ status: 404, message: res.message });
      }
    } finally {
      setLoadingRuleSets(false);
    }
  }, [appId]);

  const loadPayslips = useCallback(async () => {
    setLoadingPayslips(true);
    setPayslipsError(null);
    try {
      const res = await listMyPayslipsAction(appId);
      if (res.ok) {
        setPayslips(res.data);
      } else if (res.status === 404) {
        setGlobalError({ status: 404, message: res.message });
      } else {
        setPayslipsError(res.message);
      }
    } finally {
      setLoadingPayslips(false);
    }
  }, [appId]);

  const loadRunDetail = useCallback(
    async (runId: string) => {
      setLoadingRunDetail(true);
      setRunDetail(null);
      setRunError(null);
      try {
        const res = await getPayrollRunAction(appId, runId);
        if (res.ok) {
          setRunDetail(res.data);
        } else {
          setRunDetail(null);
          setRunError(res.message);
        }
      } finally {
        setLoadingRunDetail(false);
      }
    },
    [appId],
  );

  useEffect(() => {
    if (!hasPayrollFeature) return;
    let active = true;
    void (async () => {
      const [accessRes, periodsRes, ruleSetsRes, payslipsRes, members] = await Promise.all([
        getPayrollAccessAction(appId),
        listPeriodsAction(appId),
        listRuleSetsAction(appId),
        listMyPayslipsAction(appId),
        listPayrollTenantMembersAction(appId),
      ]);
      if (!active) return;

      if (accessRes.ok) {
        setAccess(accessRes.data);
        const firstTab = TABS.find((t) => canPayroll(accessRes.data, t.permission));
         setActiveTab((prev) => {
           const permission = prev === "run_detail"
             ? "runs.read"
             : TABS.find((t) => t.key === prev)?.permission;
            return permission && canPayroll(accessRes.data, permission)
              ? prev
              : (firstTab?.key ??
                (canPayroll(accessRes.data, "runs.read") ? "run_detail" : prev));
         });
       } else if (accessRes.status === 404) {
         setGlobalError({ status: 404, message: accessRes.message });
       } else if (accessRes.status === 403) {
         setGlobalError({ status: 403, message: accessRes.message });
      }

      setTenantMembers(members);

      if (ruleSetsRes.ok) {
        setRuleSets(ruleSetsRes.data);
      } else if (ruleSetsRes.status === 404) {
        setGlobalError({ status: 404, message: ruleSetsRes.message });
      }
      setLoadingRuleSets(false);

      if (payslipsRes.ok) {
        setPayslips(payslipsRes.data);
      } else if (payslipsRes.status === 404) {
        setGlobalError({ status: 404, message: payslipsRes.message });
      } else {
        setPayslipsError(payslipsRes.message);
      }
      setLoadingPayslips(false);

      let firstId: string | null = null;
      if (periodsRes.ok) {
        setPeriods(periodsRes.data);
        firstId = periodsRes.data.some((p) => p.id === initialPeriodId)
            ? initialPeriodId!
            : periodsRes.data[0]?.id ?? null;
        setSelectedPeriodId(firstId);
        if (firstId) {
          const detailRes = await getPeriodDetailAction(appId, firstId);
          if (active && detailRes.ok) {
            setPeriodDetail(detailRes.data);
          }
        }
      } else if (periodsRes.status === 404) {
        setGlobalError({ status: 404, message: periodsRes.message });
       } else if (periodsRes.status === 403) {
         setPeriods([]);
          setActiveTab((prev) => prev === "periods"
            ? (accessRes.ok && canPayroll(accessRes.data, "payslips.read")
                ? "my_payslips" : accessRes.ok && canPayroll(accessRes.data, "rules.read")
                  ? "rule_sets" : accessRes.ok && canPayroll(accessRes.data, "runs.read")
                    ? "run_detail" : prev)
            : prev);
       }
       setLoadingPeriods(false);
       if (initialTab === "run_detail" && initialRunId &&
           accessRes.ok && canPayroll(accessRes.data, "runs.read")) {
         const runRes = await getPayrollRunAction(appId, initialRunId);
         if (!active) return;
         if (runRes.ok) {
           if (initialPeriodId && runRes.data.periodId !== initialPeriodId) {
             setRunError("Lần tính không thuộc kỳ lương đã chọn.");
           } else {
             setRunDetail(runRes.data);
              if (periodsRes.ok && runRes.data.periodId !== firstId &&
                 periodsRes.data.some((p) => p.id === runRes.data.periodId)) {
               setSelectedPeriodId(runRes.data.periodId);
               const correctPeriod = await getPeriodDetailAction(appId, runRes.data.periodId);
               if (active && correctPeriod.ok) setPeriodDetail(correctPeriod.data);
             }
           }
         } else {
           setRunError(runRes.message);
         }
       }
    })();

    return () => {
      active = false;
    };
  }, [appId, hasPayrollFeature, initialPeriodId, initialRunId, initialTab]);

  if (!hasPayrollFeature || globalError?.status === 404) {
    return (
      <div className="page" style={{ padding: 24 }}>
        <div className="panel" style={{ padding: 32 }} role="alert">
          <h1 style={{ margin: "0 0 8px", fontSize: 18 }}>
            Ứng dụng chưa bật Tiền lương
          </h1>
          <p style={{ margin: 0, color: "var(--ws-muted)" }}>
            {globalError?.message ||
              "Ứng dụng này chưa bật chức năng Tiền lương (hr.payroll) ở phiên bản đã xuất bản."}
          </p>
        </div>
      </div>
    );
  }

  if (globalError?.status === 403) {
    return (
      <div className="page" role="alert">
        Bạn chưa được cấp quyền truy cập Tiền lương trong ứng dụng này.
      </div>
    );
  }

  return (
    <div className="page" style={{ display: "grid", gap: 16 }}>
      <header className="page-header">
        <div>
          <div className="eyebrow">NHÂN SỰ · TIỀN LƯƠNG</div>
          <h1>Tiền lương — {appName}</h1>
          <p style={{ margin: "4px 0 0", color: "var(--ws-muted)", fontSize: 13 }}>
            {PAYROLL_DEMO_NOTICE}
          </p>
          <Link href={`/app/${appId}/nhan-su/tong-quan`}>
            ← Tổng quan nhân sự
          </Link>
        </div>
      </header>

      {/* Thanh tab */}
      <div
        role="tablist"
        aria-label="Các mục Tiền lương"
        style={{ display: "flex", gap: 8, flexWrap: "wrap" }}
      >
        {TABS.filter((tab) => canPayroll(access, tab.permission)).map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.key}
            className={`button ${activeTab === tab.key ? "primary" : "secondary"}`}
             onClick={() => navigate(tab.key, selectedPeriodId)}
            data-testid={`payroll-tab-${tab.key}`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {access === null && !globalError && (
        <p style={{ margin: 0, color: "var(--ws-muted)" }}>Đang tải quyền truy cập...</p>
      )}

      {access !== null && !TABS.some((t) => canPayroll(access, t.permission)) &&
        !canPayroll(access, "runs.read") && (
        <div className="panel" style={{ padding: 20 }} role="status">
          Bạn chưa được cấp quyền nào trong Tiền lương. Hãy liên hệ quản trị ứng dụng.
        </div>
      )}

      {activeTab === "periods" && canPayroll(access, "periods.read") && (
        <PayrollPeriodsTab
          access={access}
          appId={appId}
          periods={periods}
          selectedPeriodId={selectedPeriodId}
          periodDetail={periodDetail}
          loadingPeriods={loadingPeriods}
          loadingDetail={loadingPeriodDetail}
          approvedRuleSets={approvedRuleSets}
          onSelectPeriod={(id) => {
            setSelectedPeriodId(id);
            navigate("periods", id);
            void loadPeriodDetail(id);
          }}
          onRefreshPeriods={loadPeriods}
          onRefreshDetail={async () => {
            if (selectedPeriodId) await loadPeriodDetail(selectedPeriodId);
          }}
          onOpenManualInput={(periodId) => {
            setSelectedPeriodId(periodId);
            navigate("manual_input", periodId);
          }}
          onOpenRunDetail={(runId) => {
            navigate("run_detail", selectedPeriodId, runId);
            void loadRunDetail(runId);
          }}
        />
      )}

      {activeTab === "manual_input" && canPayroll(access, "inputs.import") && (
        <PayrollManualInputTab
          appId={appId}
          periods={periods}
          selectedPeriodId={selectedPeriodId}
          ruleSets={ruleSets}
          tenantMembers={tenantMembers}
          onImported={async (periodId) => {
            setSelectedPeriodId(periodId);
            await loadPeriodDetail(periodId);
            navigate("periods", periodId);
          }}
        />
      )}

      {activeTab === "run_detail" && canPayroll(access, "runs.read") && (
        <div style={{ display: "grid", gap: 12 }}>
          {runError && <p role="alert">{runError}</p>}
          {!canPayroll(access, "periods.read") && (
            <form onSubmit={(event) => {
              event.preventDefault();
              const runId = runIdInput.trim();
              if (!runId) return;
              navigate("run_detail", null, runId);
              void loadRunDetail(runId);
            }}>
              <label htmlFor="payroll-run-id">Mã lần tính được chia sẻ</label>{" "}
              <input id="payroll-run-id" required value={runIdInput}
                onChange={(event) => setRunIdInput(event.target.value)} />{" "}
              <button type="submit" className="button secondary">Mở lần tính</button>
            </form>
          )}
          {canPayroll(access, "periods.read") && (
            <div>
              <button
                type="button"
                className="button secondary"
                onClick={() => navigate("periods", selectedPeriodId)}
                data-testid="btn-back-to-periods"
              >
                ← Quay lại Kỳ lương
              </button>
            </div>
          )}
          <PayrollRunDetailTab
            access={access}
            appId={appId}
            runDetail={runDetail}
            loading={loadingRunDetail}
            periodRuns={periodDetail?.runs ?? []}
            ruleSets={ruleSets}
            onRefreshRun={loadRunDetail}
            onRefreshPeriod={async () => {
              if (selectedPeriodId) await loadPeriodDetail(selectedPeriodId);
              await loadPeriods(selectedPeriodId ?? undefined);
              await loadPayslips();
            }}
          />
        </div>
      )}

      {activeTab === "rule_sets" && canPayroll(access, "rules.read") && (
        <PayrollRuleSetsTab
          access={access}
          appId={appId}
          ruleSets={ruleSets}
          loading={loadingRuleSets}
          onRefresh={loadRuleSets}
        />
      )}

      {activeTab === "my_payslips" && canPayroll(access, "payslips.read") && (
        <PayrollMyPayslipsTab
          payslips={payslips}
          loading={loadingPayslips}
          error={payslipsError}
          onReload={loadPayslips}
        />
      )}
    </div>
  );
}
