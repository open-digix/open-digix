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

import type { AppSummary, AppVersionStatus, StartingPoint } from "./types";

export interface GroupedAppSummary {
  appId: string;
  appKey: string;
  name: string;
  schemaVersion: "1.0" | "2.5";
  startingPoint?: StartingPoint;
  updatedAt?: string;
  published?: {
    version: number;
    updatedAt?: string;
  };
  latestDraft?: {
    version: number;
    versionStatus: AppVersionStatus | string;
    lockVersion?: number;
    updatedAt?: string;
  };
  /** Phiên bản cao nhất của ứng dụng (dùng để hiển thị trạng thái chính ở /builder) */
  latestVersion: number;
  latestStatus: AppVersionStatus | string;
}

/**
 * Gộp danh sách trả về từ GET /v1/apps (mỗi phiên bản một dòng) thành 1 mục duy nhất theo appId,
 * tách riêng bản đã xuất bản mới nhất (`published`) và bản nháp/chưa xuất bản mới nhất (`latestDraft`).
 */
export function groupAppVersions(
  rows: readonly AppSummary[],
): GroupedAppSummary[] {
  const byAppId = new Map<string, GroupedAppSummary>();
  const order: string[] = [];

  for (const row of rows) {
    if (!row?.appId) continue;
    const effectiveStatus = (row.versionStatus || row.status || "draft").toLowerCase();
    const isPublished = effectiveStatus === "published";

    let entry = byAppId.get(row.appId);
    if (!entry) {
      entry = {
        appId: row.appId,
        appKey: row.appKey,
        name: row.name,
        schemaVersion: row.schemaVersion,
        startingPoint: row.startingPoint,
        updatedAt: row.updatedAt,
        latestVersion: row.version,
        latestStatus: effectiveStatus,
      };
      byAppId.set(row.appId, entry);
      order.push(row.appId);
    } else if (row.version >= entry.latestVersion) {
      entry.latestVersion = row.version;
      entry.latestStatus = effectiveStatus;
      entry.name = row.name || entry.name;
      if (row.startingPoint) entry.startingPoint = row.startingPoint;
      if (row.updatedAt) entry.updatedAt = row.updatedAt;
    }

    if (isPublished) {
      if (!entry.published || row.version > entry.published.version) {
        entry.published = {
          version: row.version,
          updatedAt: row.updatedAt,
        };
      }
    } else {
      if (!entry.latestDraft || row.version > entry.latestDraft.version) {
        entry.latestDraft = {
          version: row.version,
          versionStatus: effectiveStatus,
          lockVersion: row.lockVersion,
          updatedAt: row.updatedAt,
        };
      }
    }
  }

  const grouped = order.map((id) => byAppId.get(id)!);
  return grouped.sort((a, b) => {
    const timeA = a.updatedAt ? Date.parse(a.updatedAt) : 0;
    const timeB = b.updatedAt ? Date.parse(b.updatedAt) : 0;
    const validA = Number.isNaN(timeA) ? 0 : timeA;
    const validB = Number.isNaN(timeB) ? 0 : timeB;
    return validB - validA;
  });
}
