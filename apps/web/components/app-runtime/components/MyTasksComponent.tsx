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

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { NormalizedComponent, DataSource } from "@/lib/app-runtime/types";
import { getRoleLabel } from "@/lib/tenant/types";
import { RUNTIME_ACCESS_ROLE_ID } from "@/lib/app-runtime/permissions";
import AttendanceTasks from "@/components/attendance/AttendanceTasks";

export interface MyTasksComponentProps {
  component: NormalizedComponent;
  dataSource: DataSource;
  appId?: string;
  pageId?: string;
  readOnlyPreview?: boolean;
  currentMembershipId?: string;
  userRoles?: string[];
}

function getRecordTitle(
  item: Record<string, unknown>,
  resource: string,
): string {
  return (
    (item.name as string) ||
    (item.title as string) ||
    (item.customer_code as string) ||
    (item.sku as string) ||
    (item.business_record_id as string) ||
    `${resource} #${String(item.id || "").slice(0, 8)}`
  );
}

function getRecordStageLabel(
  item: Record<string, unknown>,
  resource: string,
): string {
  if (resource === "requests") {
    const status = String(item.status || "draft");
    switch (status) {
      case "draft":
        return "Nháp (cần gửi)";
      case "pending":
      case "submitted":
        return "Chờ duyệt";
      case "approved":
        return "Đã duyệt (chờ nhập kho)";
      case "rejected":
        return "Từ chối";
      default:
        return status;
    }
  }
  if (resource === "opportunities") {
    const stage = String(item.stage || "new");
    switch (stage) {
      case "new":
        return "Tiếp nhận";
      case "qualified":
        return "Thẩm định";
      case "proposal":
        return "Đề xuất";
      case "won":
        return "Chốt thắng";
      default:
        return stage;
    }
  }
  return String(item.status || "Đang xử lý");
}

function filterTasksForRole(
  items: Record<string, unknown>[],
  resource: string,
  userRoles?: string[],
  currentMembershipId?: string,
): Record<string, unknown>[] {
  if (resource === "requests") {
    const roles = userRoles || [];
    if (roles.includes("approver")) {
      return items.filter(
        (it) =>
          (it.status === "submitted" || it.status === "pending") &&
          (!currentMembershipId ||
            (it.requester_membership_id || it.requesterMembershipId) !==
              currentMembershipId),
      );
    }
    if (roles.includes("warehouse")) {
      return items.filter((it) => it.status === "approved");
    }
    if (roles.includes("buyer")) {
      return items.filter(
        (it) =>
          (it.status === "draft" || it.status === "submitted") &&
          (!currentMembershipId ||
            (it.requester_membership_id || it.requesterMembershipId) ===
              currentMembershipId),
      );
    }
    return items.filter(
      (it) => it.status === "submitted" || it.status === "draft",
    );
  }
  if (resource === "opportunities") {
    return items.filter((it) => {
      const open = it.stage !== "won";
      if (!open) return false;
      if (!currentMembershipId) return true;
      const owner = it.assignee_membership_id || it.created_by_membership_id;
      return owner === currentMembershipId;
    });
  }
  return items.slice(0, 5);
}

export default function MyTasksComponent(props: MyTasksComponentProps) {
  if (props.component.featureId === "hr.attendance") {
    return (
      <AttendanceTasks
        appId={props.appId}
        readOnlyPreview={props.readOnlyPreview}
      />
    );
  }
  return <GenericMyTasksComponent {...props} />;
}

function GenericMyTasksComponent({
  component,
  dataSource,
  appId,
  pageId,
  readOnlyPreview,
  currentMembershipId,
  userRoles,
}: MyTasksComponentProps) {
  const router = useRouter();
  const requestKey = JSON.stringify([
    component.resource,
    component.featureId,
    userRoles,
    currentMembershipId,
  ]);
  const [result, setResult] = useState<{
    key: string;
    tasks: Record<string, unknown>[];
    errorMsg: string | null;
  } | null>(null);

  const primaryRole =
    userRoles && userRoles.length > 0 ? userRoles[0] : undefined;
  const roleDisplay =
    primaryRole && primaryRole !== RUNTIME_ACCESS_ROLE_ID
      ? getRoleLabel(primaryRole)
      : "Thành viên được phân quyền";

  useEffect(() => {
    let active = true;
    dataSource
      .list(component.resource, {
        limit: 100,
        featureId: component.featureId,
        ...(component.resource === "requests" && userRoles?.includes("approver")
          ? { status: "submitted" }
          : {}),
        ...(component.resource === "requests" &&
        userRoles?.includes("warehouse")
          ? { status: "approved" }
          : {}),
      })
      .then((res) => {
        if (!active) return;
        const filtered = filterTasksForRole(
          res.items,
          component.resource,
          userRoles,
          currentMembershipId,
        );
        setResult({
          key: requestKey,
          tasks: filtered.slice(0, 5),
          errorMsg: null,
        });
      })
      .catch((err: unknown) => {
        if (!active) return;
        const status = (err as { status?: number })?.status;
        setResult({
          key: requestKey,
          tasks: [],
          errorMsg:
            status === 403
              ? "Bạn chưa có quyền xem danh sách việc của mục này."
              : "Không thể tải danh sách việc cần xử lý.",
        });
      });
    return () => {
      active = false;
    };
  }, [
    component.resource,
    component.featureId,
    dataSource,
    userRoles,
    currentMembershipId,
    requestKey,
  ]);

  const loading = result?.key !== requestKey;
  const tasks = loading ? [] : result.tasks;
  const errorMsg = loading ? null : result.errorMsg;

  const targetPageSlug =
    component.resource === "requests"
      ? "purchase"
      : component.resource === "opportunities"
        ? "pipeline"
        : pageId || "overview";

  return (
    <section
      className="panel"
      style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12 }}
      data-testid={`hpdi-h-${component.id}`}
      aria-label={component.label || "H · Việc của tôi & Trách nhiệm"}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span
            className="badge"
            data-zone-badge=""
            style={{
              background: "var(--ws-bg-soft)",
              color: "var(--ws-accent)",
              border: "1px solid var(--ws-border)",
              fontWeight: 700,
              fontSize: 11,
            }}
          >
            H · Con người
          </span>
          <h3
            style={{
              margin: 0,
              fontSize: 15,
              fontWeight: 700,
              color: "var(--ws-ink)",
            }}
          >
            {component.label || "Việc của tôi & Trách nhiệm"}
          </h3>
        </div>
        <span style={{ fontSize: 12, color: "var(--ws-muted)" }}>
          Vai trò:{" "}
          <strong style={{ color: "var(--ws-text)" }}>{roleDisplay}</strong>
        </span>
      </div>

      {loading ? (
        <p style={{ margin: 0, fontSize: 13, color: "var(--ws-muted)" }}>
          Đang tải công việc thuộc trách nhiệm của bạn...
        </p>
      ) : errorMsg ? (
        <div role="alert" className="info-banner" style={{ fontSize: 12 }}>
          {errorMsg}
        </div>
      ) : tasks.length === 0 ? (
        <p style={{ margin: 0, fontSize: 13, color: "var(--ws-muted)" }}>
          Không có việc phù hợp trong các bản ghi gần đây; mở danh sách để xem
          toàn bộ.
        </p>
      ) : (
        <ul
          style={{
            listStyle: "none",
            margin: 0,
            padding: 0,
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          {tasks.map((item, idx) => {
            const id = String(item.id || idx);
            return (
              <li
                key={id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                  padding: "10px 12px",
                  borderRadius: 8,
                  border: "1px solid var(--ws-border)",
                  background: "var(--ws-bg-surface-2)",
                  flexWrap: "wrap",
                }}
              >
                <div
                  style={{ display: "flex", flexDirection: "column", gap: 2 }}
                >
                  <span
                    style={{
                      fontSize: 13,
                      fontWeight: 600,
                      color: "var(--ws-ink)",
                    }}
                  >
                    {getRecordTitle(item, component.resource)}
                  </span>
                  <span style={{ fontSize: 12, color: "var(--ws-muted)" }}>
                    Trạng thái: {getRecordStageLabel(item, component.resource)}
                  </span>
                </div>
                {!readOnlyPreview && appId && item.id ? (
                  <button
                    type="button"
                    className="button secondary"
                    style={{
                      fontSize: 12,
                      padding: "5px 10px",
                      height: "auto",
                    }}
                    onClick={() =>
                      router.push(
                        `/app/${appId}/${targetPageSlug}?recordId=${encodeURIComponent(
                          String(item.id),
                        )}&resource=${encodeURIComponent(component.resource)}`,
                      )
                    }
                  >
                    Mở xử lý
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
