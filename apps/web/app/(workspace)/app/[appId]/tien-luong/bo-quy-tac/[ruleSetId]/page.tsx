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
import PayrollRuleSetDetail from "../../../../../../../components/payroll/PayrollRuleSetDetail";

export const metadata: Metadata = {
  title: "Chi tiết bộ quy tắc · Tiền lương · DigiX",
};

interface RuleSetDetailPageProps {
  params: Promise<{ appId: string; ruleSetId: string }>;
}

async function RuleSetDetailPageContent({ params }: RuleSetDetailPageProps) {
  const { appId, ruleSetId } = await params;
  return (
    <PayrollRuleSetDetail
      appId={(appId || "").trim()}
      ruleSetId={(ruleSetId || "").trim()}
    />
  );
}

export default function RuleSetDetailPage({ params }: RuleSetDetailPageProps) {
  return (
    <Suspense
      fallback={
        <div className="page" style={{ padding: 24 }}>
          <div className="panel" style={{ padding: 32, textAlign: "center" }}>
            <p style={{ margin: 0, color: "var(--ws-muted)" }}>
              Đang tải chi tiết bộ quy tắc...
            </p>
          </div>
        </div>
      }
    >
      <RuleSetDetailPageContent params={params} />
    </Suspense>
  );
}
