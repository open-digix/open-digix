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

import { Suspense } from "react";
import type { Metadata } from "next";
import { getRuntimeDetailed } from "../../../../../lib/app-config/client";
import PayrollWorkspace from "../../../../../components/payroll/PayrollWorkspace";

export const metadata: Metadata = {
  title: "Tiền lương · DigiX",
};

interface AppPayrollPageProps {
  params: Promise<{ appId: string }>;
  searchParams: Promise<{ tab?: string; period?: string; run?: string }>;
}

async function AppPayrollPageContent({
  params,
  searchParams,
}: {
  params: Promise<{ appId: string }>;
  searchParams: Promise<{ tab?: string; period?: string; run?: string }>;
}) {
  const [{ appId }, { tab, period, run }] = await Promise.all([params, searchParams]);
  const trimmedAppId = (appId || "").trim();

  let appName = "Ứng dụng";
  let hasPayrollFeature = false;

  try {
    const runtimeRes = await getRuntimeDetailed(trimmedAppId);
    if (runtimeRes.ok) {
      appName = runtimeRes.app.name || "Ứng dụng";
      // Nhân viên (employee) không có quyền đọc bảng nên features trong runtime có thể đã bị lọc;
      // cho phép gọi tiếp trang Tiền lương nếu app tồn tại để /payslips/me tự kiểm tra 404 khi chưa bật hr.payroll.
      hasPayrollFeature = true;
    } else if (runtimeRes.reason === "forbidden") {
      // Tài khoản thuộc app (ví dụ employee không có quyền trang nào) vẫn có thể mở /payslips/me
      hasPayrollFeature = true;
    }
  } catch {
    hasPayrollFeature = false;
  }

  return (
    <PayrollWorkspace
      key={`${trimmedAppId}:${tab ?? ""}:${period ?? ""}:${run ?? ""}`}
      appId={trimmedAppId}
      appName={appName}
      hasPayrollFeature={hasPayrollFeature}
      initialTab={tab}
      initialPeriodId={period}
      initialRunId={run}
    />
  );
}

export default function AppPayrollPage({ params, searchParams }: AppPayrollPageProps) {
  return (
    <Suspense
      fallback={
        <div className="page" style={{ padding: 24 }}>
          <div className="panel" style={{ padding: 32, textAlign: "center" }}>
            <p style={{ color: "var(--ws-muted)" }}>
              Đang tải phân hệ Tiền lương...
            </p>
          </div>
        </div>
      }
    >
      <AppPayrollPageContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}
