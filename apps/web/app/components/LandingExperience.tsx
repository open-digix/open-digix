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

import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import EnforceLightMode from "@/components/common/EnforceLightMode";
import DigixLanding from "./landing/DigixLanding";

type AuthMode = "login" | "register";

export default function LandingExperience({ initialAuth }: { initialAuth?: AuthMode }) {
  const router = useRouter();
  const [authMode, setAuthMode] = useState<AuthMode | null>(initialAuth ?? null);
  const authTriggerRef = useRef<HTMLButtonElement>(null);
  const authCloseRef = useRef<HTMLButtonElement>(null);

  const openAuth = useCallback((mode: AuthMode) => {
    setAuthMode(mode);
  }, []);

  const handleOpenLogin = useCallback(() => {
    openAuth("login");
  }, [openAuth]);

  const closeAuth = useCallback(() => {
    setAuthMode(null);
    if (initialAuth) router.replace("/");
    else authTriggerRef.current?.focus();
  }, [initialAuth, router]);

  useEffect(() => {
    if (!authMode) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    authCloseRef.current?.focus();
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setAuthMode(null);
        if (initialAuth) router.replace("/");
        else authTriggerRef.current?.focus();
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [authMode, initialAuth, router]);

  return (
    <>
      <EnforceLightMode />
      <DigixLanding onLogin={handleOpenLogin} signinRef={authTriggerRef} />

      {authMode && (
        <div className="landing-auth-backdrop">
          <button
            className="landing-auth-dismiss"
            type="button"
            aria-label="Đóng hộp thoại"
            onClick={closeAuth}
          />
          <section
            className="landing-auth-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="landing-auth-heading"
          >
            <div className="landing-auth-header">
              <div className="landing-auth-tabs" role="group" aria-label="Tài khoản DigiX">
                <button
                  type="button"
                  className={authMode === "login" ? "active" : ""}
                  onClick={() => setAuthMode("login")}
                >
                  Đăng nhập
                </button>
                <button
                  type="button"
                  className={authMode === "register" ? "active" : ""}
                  onClick={() => {
                    setAuthMode(null);
                    router.push("/register");
                  }}
                >
                  Đăng ký
                </button>
              </div>
              <button
                className="landing-auth-close"
                type="button"
                ref={authCloseRef}
                aria-label="Đóng"
                onClick={closeAuth}
              >
                <svg
                  aria-hidden="true"
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>
            <p className="landing-auth-label">
              {authMode === "login" ? "CHÀO MỪNG TRỞ LẠI" : "BẮT ĐẦU CÙNG DIGIX"}
            </p>
            <h2 id="landing-auth-heading">
              {authMode === "login" ? "Đăng nhập tài khoản" : "Đăng ký tài khoản"}
            </h2>
            {authMode === "login" ? (
              <>
                <p>Bạn sẽ được chuyển đến trang đăng nhập an toàn của DigiX.</p>
                <button
                  className="landing-auth-primary"
                  type="button"
                  onClick={() => void signIn("keycloak", { callbackUrl: "/dashboard" })}
                >
                  Tiếp tục đăng nhập
                </button>
              </>
            ) : (
              <>
                <p>
                  Tính năng tự đăng ký chưa được bật. Vui lòng liên hệ quản trị viên để được cấp tài
                  khoản và quyền truy cập doanh nghiệp.
                </p>
                <button
                  className="landing-auth-primary"
                  type="button"
                  onClick={() => setAuthMode("login")}
                >
                  Đã có tài khoản? Đăng nhập
                </button>
              </>
            )}
          </section>
        </div>
      )}
    </>
  );
}
