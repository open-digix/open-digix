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

import LogoutButton from "../../app/components/LogoutButton";
import type { MeMembership } from "../../lib/tenant/types";

export interface NoActiveTenantStateProps {
  memberships: readonly MeMembership[];
}

/**
 * Hiện khi tài khoản đăng nhập được nhưng không còn doanh nghiệp nào đang hoạt động
 * (bị quản trị tạm khóa, bị gỡ, hoặc doanh nghiệp bị ngừng). Thay cho trang trống.
 */
export default function NoActiveTenantState({
  memberships,
}: NoActiveTenantStateProps) {
  const suspended = memberships.filter((m) => m.status === "suspended");
  const tenantSuspended = memberships.filter(
    (m) => m.status === "active" && m.tenant.status !== "active",
  );

  let title = "Tài khoản chưa được cấp quyền vào doanh nghiệp nào";
  let detail =
    "Vui lòng liên hệ quản trị doanh nghiệp để được thêm vào doanh nghiệp trước khi truy cập.";
  if (suspended.length > 0) {
    const names = suspended.map((m) => m.tenant.name).join(", ");
    title = "Tài khoản đang bị tạm khóa";
    detail = `Quản trị đã tạm khóa tài khoản của bạn ở doanh nghiệp ${names}. Liên hệ quản trị doanh nghiệp để được mở khóa.`;
  } else if (tenantSuspended.length > 0) {
    title = "Doanh nghiệp đang tạm ngừng hoạt động";
    detail =
      "Doanh nghiệp của bạn hiện không hoạt động. Liên hệ quản trị doanh nghiệp để biết thêm.";
  }

  return (
    <div
      className="page"
      style={{ display: "flex", justifyContent: "center", paddingTop: 48 }}
      data-testid="no-active-tenant"
    >
      <div
        className="panel"
        style={{
          maxWidth: 480,
          width: "100%",
          padding: 28,
          textAlign: "center",
        }}
      >
        <div
          className="info-banner"
          role="alert"
          style={{ borderColor: "var(--ws-warning)", marginBottom: 16 }}
        >
          <b>{title}</b>
        </div>
        <p
          style={{
            color: "var(--ws-muted)",
            margin: "0 0 22px",
            fontSize: 13,
            lineHeight: 1.6,
          }}
        >
          {detail}
        </p>
        <div style={{ display: "flex", justifyContent: "center", gap: 10 }}>
          <a href="/apps" className="button primary">
            Thử lại
          </a>
          <LogoutButton className="button secondary" />
        </div>
      </div>
    </div>
  );
}
