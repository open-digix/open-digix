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

import { connection } from "next/server";
import { redirect } from "next/navigation";
import Link from "next/link";

import { getTenantContext } from "../../../../lib/api/server";
import { isValidUUID } from "../../../../lib/builder/types";
import { getDraftAction } from "../../../../lib/builder/actions";
import {
  getDraft as getDraftV25,
  getCatalogFeatures,
  getAppConfigApiMode,
  getPublishedVersion,
  hasMockAppPublisherRole,
  listApps,
} from "../../../../lib/app-config/client";
import { groupAppVersions } from "../../../../lib/app-config/app-list";
import type { PublishedAppV25 } from "../../../../lib/app-runtime/types";
import AppDesignerV25 from "../../../../components/app-builder/AppDesignerV25";
import Stepper from "../../../../components/builder/Stepper";
import SourceEditor from "../../../../components/builder/SourceEditor";
import NormalizeView from "../../../../components/builder/NormalizeView";
import BuilderView from "../../../../components/builder/BuilderView";
import ValidateView from "../../../../components/builder/ValidateView";
import type {
  BuilderApplicationDefinitionV1,
  BuilderDesignMetadata,
} from "../../../../lib/builder/types";

export interface BuilderAppPageProps {
  params: Promise<{ appId: string }>;
  searchParams: Promise<{ step?: string; "canh-bao"?: string; version?: string }>;
}

export default async function BuilderAppPageContent({
  params,
  searchParams,
}: BuilderAppPageProps) {
  await connection();
  const context = await getTenantContext();

  if (!context) {
    redirect("/login");
  }

  const { appId } = await params;
  const resolvedSearchParams = await searchParams;
  const step = resolvedSearchParams.step || "source";
  const canhBao = resolvedSearchParams["canh-bao"];

  if (!isValidUUID(appId)) {
    return (
      <div className="page">
        <div className="info-banner" style={{ borderColor: "var(--ws-danger)" }}>
          <b>Lỗi:</b> Mã ứng dụng &quot;{appId}&quot; không đúng định dạng UUID.
        </div>
        <Link href="/builder" className="button secondary" style={{ marginTop: 16 }}>
          ← Về danh sách ứng dụng
        </Link>
      </div>
    );
  }

  const { roles, currentTenant, currentMembership } = context;
  const canAccess = roles.some((r) =>
    ["designer", "publisher", "tenant_admin"].includes(r),
  );
  const canEdit = roles.some((r) => ["designer", "tenant_admin"].includes(r));
  const canPublish = roles.some((r) =>
    ["publisher", "tenant_admin"].includes(r),
  );
  const isTenantAdmin = roles.includes("tenant_admin");

  if (!canAccess) {
    return (
      <div className="page">
        <div className="panel" style={{ padding: 48, textAlign: "center" }}>
          <strong style={{ color: "var(--ws-danger)", fontSize: 18 }}>
            403 - Quyền truy cập bị từ chối
          </strong>
          <p style={{ marginTop: 8 }}>
            Bạn không có quyền truy cập ứng dụng quy trình này.
          </p>
          <Link href="/dashboard" className="button secondary" style={{ marginTop: 16 }}>
            ← Về tổng quan
          </Link>
        </div>
      </div>
    );
  }

  // First, check if this is a v2.5 draft
  let v25Draft: Awaited<ReturnType<typeof getDraftV25>> | null = null;
  let v25CatalogFeatures: Awaited<ReturnType<typeof getCatalogFeatures>>["features"] = [];
  let v25DraftStatus: string = "draft";
  let v25LatestPublished: PublishedAppV25 | null = null;
  const isMockMode = getAppConfigApiMode() === "mock";

  const parsedVersionParam = resolvedSearchParams.version
    ? Number.parseInt(resolvedSearchParams.version, 10)
    : NaN;
  let targetVersion: number | undefined =
    Number.isInteger(parsedVersionParam) && parsedVersionParam >= 1
      ? parsedVersionParam
      : undefined;

  try {
    let summaryStatus: string | undefined;
    try {
      const apps = groupAppVersions(await listApps());
      const matchedSummary = apps.find((a) => a.appId === appId);
      if (matchedSummary) {
        if (targetVersion === undefined && matchedSummary.latestVersion >= 1) {
          targetVersion = matchedSummary.latestVersion;
        }
        summaryStatus = matchedSummary.latestStatus;
      }
    } catch {
      // Ignore summary lookup failures and proceed with direct draft fetch
    }

    const draft = await getDraftV25(appId, targetVersion);
    if (draft?.definition?.schemaVersion === "2.5") {
      v25Draft = draft;
      v25DraftStatus = draft.status || summaryStatus || "draft";
      const catalogRes = await getCatalogFeatures();
      v25CatalogFeatures = catalogRes.features;

      const currentVer = draft.version ?? draft.definition.version ?? 1;
      try {
        if (currentVer > 1) {
          v25LatestPublished = await getPublishedVersion(appId, currentVer - 1);
        } else if (v25DraftStatus === "published") {
          v25LatestPublished = await getPublishedVersion(appId, 1);
        }
      } catch {
        v25LatestPublished = null;
      }
    }
  } catch {
    // If not found in v2.5 store, fallback to v1 workflow below
  }

  if (v25Draft?.definition?.schemaVersion === "2.5") {
    let initialMissingPublisherRole = false;
    if (isMockMode && isTenantAdmin && !roles.includes("publisher")) {
      const membershipId = currentMembership?.id || "mock-membership-default";
      const hasPublisher = await hasMockAppPublisherRole(appId, membershipId);
      initialMissingPublisherRole = !hasPublisher;
    }

    return (
      <AppDesignerV25
        initialDraft={v25Draft.definition}
        initialDraftStatus={v25DraftStatus}
        initialLockVersion={v25Draft.lockVersion}
        initialSnapshotChecksum={v25Draft.snapshotChecksum}
        initialLatestPublished={v25LatestPublished}
        catalogFeatures={v25CatalogFeatures}
        isMockMode={isMockMode}
        canEdit={canEdit}
        canPublish={canPublish}
        isTenantAdmin={isTenantAdmin}
        currentMembershipId={currentMembership?.id}
        initialMissingPublisherRole={initialMissingPublisherRole}
        canhBao={canhBao}
      />
    );
  }

  // --- Fallback to Legacy v1.0 Workflow ---
  const validStep = (
    ["source", "normalize", "edit", "validate"].includes(step)
      ? step
      : "source"
  ) as "source" | "normalize" | "edit" | "validate";

  // Check draft content for edit and validate steps
  let initialDraft: {
    definition: BuilderApplicationDefinitionV1;
    lockVersion: number;
    revisionNo: number;
    sourceMappings?: BuilderDesignMetadata["sourceMappings"];
    openIssues?: BuilderDesignMetadata["openIssues"];
  } | null = null;
  let isDraftUnnormalized = false;

  if (validStep === "edit" || validStep === "validate") {
    const res = await getDraftAction(appId, 1);
    const def = res.data?.definition as Partial<BuilderApplicationDefinitionV1> | undefined;
    const isInvalid =
      !res.ok ||
      !def ||
      Object.keys(def).length === 0 ||
      !Array.isArray(def.roles) ||
      !Array.isArray(def.fields) ||
      !Array.isArray(def.steps) ||
      !Array.isArray(def.transitions);

    if (isInvalid) {
      isDraftUnnormalized = true;
    } else {
      initialDraft = res.data ?? null;
    }
  }

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <div className="eyebrow">
            THIẾT KẾ QUY TRÌNH v1 / BƯỚC{" "}
            {validStep === "source"
              ? "02"
              : validStep === "normalize"
                ? "03"
                : validStep === "edit"
                  ? "04"
                  : "05"}
          </div>
          <h1>Thiết kế ứng dụng</h1>
          <p>
            Mã định danh: <code>{appId}</code> · Doanh nghiệp:{" "}
            <strong>{currentTenant?.name}</strong>
          </p>
        </div>
        <div className="page-header-actions">
          <Link href="/builder" className="button secondary">
            ← Danh sách ứng dụng
          </Link>
        </div>
      </header>

      <Stepper currentStep={validStep} />

      {validStep === "source" && (
        <SourceEditor
          appId={appId}
          tenantId={currentTenant?.id ?? "default"}
          appName="Bản nháp quy trình"
          version={1}
        />
      )}

      {validStep === "normalize" && (
        <NormalizeView
          appId={appId}
          tenantId={currentTenant?.id ?? "default"}
          appName="Bản nháp quy trình"
          version={1}
        />
      )}

      {isDraftUnnormalized && (validStep === "edit" || validStep === "validate") && (
        <div className="card" style={{ padding: 24, textAlign: "center" }}>
          <div
            className="info-banner"
            style={{
              borderColor: "var(--ws-warning)",
              marginBottom: 16,
              display: "inline-block",
            }}
          >
            <b>Bản nháp chưa có nội dung — hãy lưu mô tả và chuẩn hóa trước</b>
          </div>
          <p style={{ color: "var(--ws-muted)", marginBottom: 16 }}>
            Ứng dụng cần được nhập mô tả quy trình ở bước 02 và chuẩn hóa ở bước 03 trước khi có thể chỉnh sửa bản nháp hoặc kiểm tra.
          </p>
          <Link href={`/builder/${appId}?step=source`} className="button primary">
            ← Về bước Mô tả
          </Link>
        </div>
      )}

      {validStep === "edit" && !isDraftUnnormalized && initialDraft && (
        <BuilderView
          appId={appId}
          tenantId={currentTenant?.id ?? "default"}
          version={1}
          initialDefinition={initialDraft.definition}
          initialLockVersion={initialDraft.lockVersion}
          initialRevisionNo={initialDraft.revisionNo}
          initialSourceMappings={initialDraft.sourceMappings}
          initialOpenIssues={initialDraft.openIssues}
          canEdit={canEdit}
        />
      )}

      {validStep === "validate" && !isDraftUnnormalized && (
        <ValidateView
          appId={appId}
          version={1}
          definition={initialDraft?.definition}
        />
      )}
    </div>
  );
}
