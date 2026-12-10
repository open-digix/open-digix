/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, it, expect } from "vitest";
import { groupAppVersions } from "./app-list";
import type { AppSummary } from "./types";

describe("groupAppVersions (F07)", () => {
  it("gộp chính xác các trường hợp: chỉ nháp, chỉ published, published v1 + nháp v2, failed và reconciliation_required", () => {
    const rows: AppSummary[] = [
      // App A: published v1 + draft v2 (API trả 2 dòng)
      {
        appId: "app-a",
        appKey: "erp_a",
        name: "ERP A v2",
        schemaVersion: "2.5",
        startingPoint: "erp",
        version: 2,
        status: "draft",
        versionStatus: "draft",
        lockVersion: 3,
      },
      {
        appId: "app-a",
        appKey: "erp_a",
        name: "ERP A",
        schemaVersion: "2.5",
        startingPoint: "erp",
        version: 1,
        status: "published",
        versionStatus: "published",
        lockVersion: 2,
      },
      // App B: chỉ có nháp v1
      {
        appId: "app-b",
        appKey: "crm_draft",
        name: "CRM Nháp",
        schemaVersion: "2.5",
        startingPoint: "crm",
        version: 1,
        status: "draft",
        versionStatus: "draft",
      },
      // App C: chỉ có published v1
      {
        appId: "app-c",
        appKey: "crm_pub",
        name: "CRM Đang chạy",
        schemaVersion: "2.5",
        startingPoint: "crm",
        version: 1,
        status: "published",
        versionStatus: "published",
      },
      // App D: failed
      {
        appId: "app-d",
        appKey: "app_fail",
        name: "App Lỗi",
        schemaVersion: "2.5",
        version: 1,
        status: "failed",
        versionStatus: "failed",
      },
      // App E: reconciliation_required
      {
        appId: "app-e",
        appKey: "app_recon",
        name: "App Đối soát",
        schemaVersion: "2.5",
        version: 2,
        status: "reconciliation_required",
        versionStatus: "reconciliation_required",
      },
    ];

    const grouped = groupAppVersions(rows);
    expect(grouped).toHaveLength(5);

    const appA = grouped.find((g) => g.appId === "app-a")!;
    expect(appA.published?.version).toBe(1);
    expect(appA.latestDraft).toEqual({
      version: 2,
      versionStatus: "draft",
      lockVersion: 3,
      updatedAt: undefined,
    });
    expect(appA.latestVersion).toBe(2);
    expect(appA.latestStatus).toBe("draft");

    const appB = grouped.find((g) => g.appId === "app-b")!;
    expect(appB.published).toBeUndefined();
    expect(appB.latestDraft?.version).toBe(1);

    const appC = grouped.find((g) => g.appId === "app-c")!;
    expect(appC.published?.version).toBe(1);
    expect(appC.latestDraft).toBeUndefined();

    const appD = grouped.find((g) => g.appId === "app-d")!;
    expect(appD.latestStatus).toBe("failed");
    expect(appD.latestDraft?.versionStatus).toBe("failed");

    const appE = grouped.find((g) => g.appId === "app-e")!;
    expect(appE.latestStatus).toBe("reconciliation_required");
    expect(appE.latestDraft?.versionStatus).toBe("reconciliation_required");
  });
});
