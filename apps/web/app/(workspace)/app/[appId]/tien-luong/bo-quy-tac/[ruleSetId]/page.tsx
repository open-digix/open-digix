/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { Suspense } from "react";
import PayrollRuleSetDetail from "../../../../../../../components/payroll/PayrollRuleSetDetail";
import WorkspaceLoadingSkeleton from "@/components/workspace/WorkspaceLoadingSkeleton";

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
        <WorkspaceLoadingSkeleton label="Chi tiết bộ quy tắc" />
      }
    >
      <RuleSetDetailPageContent params={params} />
    </Suspense>
  );
}
