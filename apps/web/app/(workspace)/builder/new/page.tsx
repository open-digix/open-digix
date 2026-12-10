/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import { getTenantContext } from "../../../../lib/api/server";
import {
  getCatalogFeatures,
  getPresets,
} from "../../../../lib/app-config/client";
import NewAppWizard from "../../../../components/app-builder/NewAppWizard";

export const metadata: Metadata = {
  title: "Tạo ứng dụng · DigiX",
};

async function NewAppPageContent() {
  await connection();
  const context = await getTenantContext();

  if (!context) {
    redirect("/login");
  }

  const { roles, currentTenant } = context;
  const canEdit = roles.some((r) => ["designer", "tenant_admin"].includes(r));

  if (!canEdit) {
    return (
      <div className="page">
        <div className="panel" style={{ padding: 48, textAlign: "center" }}>
          <div className="empty">
            <strong style={{ fontSize: 18, color: "var(--ws-danger)" }}>
              403 - Quyền truy cập bị từ chối
            </strong>
            <p style={{ marginTop: 8 }}>
              Bạn cần có vai trò Thiết kế (designer) hoặc Quản trị doanh nghiệp
              (tenant_admin) để tạo ứng dụng mới.
            </p>
            <div style={{ marginTop: 20 }}>
              <Link href="/builder" className="button secondary">
                ← Về danh sách ứng dụng
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const [catalogRes, presetsRes] = await Promise.all([
    getCatalogFeatures(),
    getPresets(),
  ]);

  return (
    <div className="page new-app-page">
      <NewAppWizard
        initialFeatures={catalogRes.features}
        initialPresets={presetsRes.presets}
        tenantName={currentTenant?.name}
      />
    </div>
  );
}

export default function NewAppPage() {
  return (
    <Suspense
      fallback={
        <div className="page new-app-page">
          <div className="panel" style={{ padding: 48, textAlign: "center" }}>
            <p style={{ color: "var(--ws-muted)" }}>Đang chuẩn bị trình tạo ứng dụng...</p>
          </div>
        </div>
      }
    >
      <NewAppPageContent />
    </Suspense>
  );
}
