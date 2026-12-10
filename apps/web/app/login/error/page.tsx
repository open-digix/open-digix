/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { Suspense } from "react";
import type { Metadata } from "next";
import LoginErrorView from "./LoginErrorView";
import EnforceLightMode from "@/components/common/EnforceLightMode";

export const metadata: Metadata = {
  title: "Lỗi đăng nhập · DigiX",
  description: "Trang thông báo lỗi xác thực và hỗ trợ đăng nhập DigiX.",
};

export default function LoginErrorPage() {
  return (
    <div data-theme="light">
      <EnforceLightMode />
      <Suspense
      fallback={
        <div className="landing-page" style={{ minHeight: "100vh" }}>
          <main>
            <section
              className="landing-hero"
              style={{
                minHeight: "100vh",
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
              }}
            >
              <div className="landing-auth-dialog landing-auth-error-card">
                <p className="landing-auth-label">XÁC THỰC TÀI KHOẢN</p>
                <h2>Đang tải...</h2>
              </div>
            </section>
          </main>
        </div>
      }
    >
      <LoginErrorView />
    </Suspense>
    </div>
  );
}
