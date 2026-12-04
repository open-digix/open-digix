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

import Image from "next/image";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import EnforceLightMode from "@/components/common/EnforceLightMode";

const navigation = [
  { label: "Trang chủ", href: "#home" },
  { label: "Sản phẩm", href: "#product" },
  { label: "Dự án tiêu biểu", href: "#case-studies" },
  { label: "Liên hệ", href: "#contact" },
];

type AuthMode = "login" | "register";

export default function LandingExperience({ initialAuth }: { initialAuth?: AuthMode }) {
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode | null>(initialAuth ?? null);
  const authTriggerRef = useRef<HTMLButtonElement>(null);
  const authCloseRef = useRef<HTMLButtonElement>(null);

  const openAuth = (mode: AuthMode) => {
    setMenuOpen(false);
    setAuthMode(mode);
  };

  const closeAuth = () => {
    setAuthMode(null);
    if (initialAuth) router.replace("/");
    else authTriggerRef.current?.focus();
  };

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    const closeOnResize = () => {
      if (window.innerWidth > 720) setMenuOpen(false);
    };

    window.addEventListener("keydown", closeOnEscape);
    window.addEventListener("resize", closeOnResize);
    return () => {
      window.removeEventListener("keydown", closeOnEscape);
      window.removeEventListener("resize", closeOnResize);
    };
  }, []);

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
    <div className="landing-page" data-theme="light">
      <EnforceLightMode />
      <main>
        <section className="landing-hero" id="home" aria-labelledby="landing-headline">
          <div className="landing-background" aria-hidden="true">
            <video autoPlay muted loop playsInline>
              <source
                src="https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260809_012548_ef22562c-c0ae-4816-ad9d-f8922af4e6a7.mp4"
                type="video/mp4"
              />
            </video>
          </div>

          <header className="landing-header">
            <a className="landing-logo" href="#home" aria-label="Về trang chủ DigiX">
              <Image src="/digix-logo.svg" alt="" width={52} height={52} priority />
            </a>
            <nav className="landing-desktop-nav" aria-label="Điều hướng chính">
              {navigation.map((item, index) => (
                <a key={item.href} className={index === 0 ? "active" : ""} href={item.href}>
                  {item.label}
                </a>
              ))}
            </nav>
            <button className="landing-sign-in" type="button" ref={authTriggerRef} onClick={() => openAuth("login")}>
              Đăng nhập
            </button>
            <button
              className={`landing-menu-toggle${menuOpen ? " is-open" : ""}`}
              type="button"
              aria-label={menuOpen ? "Đóng menu" : "Mở menu"}
              aria-expanded={menuOpen}
              aria-controls="landing-mobile-menu"
              onClick={() => setMenuOpen((current) => !current)}
            >
              <span /><span /><span />
            </button>
          </header>

          {menuOpen && (
            <>
              <button
                className="landing-overlay"
                type="button"
                aria-label="Đóng menu"
                onClick={() => setMenuOpen(false)}
              />
              <nav className="landing-mobile-menu" id="landing-mobile-menu" aria-label="Điều hướng trên điện thoại">
                {navigation.map((item, index) => (
                  <a
                    key={item.href}
                    className={index === 0 ? "active" : ""}
                    href={item.href}
                    onClick={() => setMenuOpen(false)}
                  >
                    {item.label}
                  </a>
                ))}
                <button className="landing-mobile-signin" type="button" onClick={() => openAuth("login")}>
                  Đăng nhập
                </button>
              </nav>
            </>
          )}

          <div className="landing-hero-copy">
            <div className="landing-eyebrow landing-reveal" style={{ animationDelay: ".1s" }}>
              <span /> TRÍ TUỆ LUÔN CHUYỂN ĐỘNG
            </div>
            <h1 className="landing-headline" id="landing-headline">
              <span>Một Nền Tảng</span>
              <span>Vạn Tiềm Năng</span>
            </h1>
            <p className="landing-subhead landing-reveal" style={{ animationDelay: ".28s" }}>
              “DigiX không chỉ cung cấp công nghệ, mà còn giúp nhìn lại và tối ưu toàn bộ cách thức vận hành”.
            </p>
            <button className="landing-cta landing-reveal" type="button" style={{ animationDelay: ".4s" }} onClick={() => router.push("/register")}>
              Bắt đầu
            </button>
          </div>
        </section>
      </main>

      {authMode && (
        <div className="landing-auth-backdrop">
          <button className="landing-auth-dismiss" type="button" aria-label="Đóng hộp thoại" onClick={closeAuth} />
          <section className="landing-auth-dialog" role="dialog" aria-modal="true" aria-labelledby="landing-auth-heading">
            <div className="landing-auth-header">
              <div className="landing-auth-tabs" role="group" aria-label="Tài khoản DigiX">
                <button type="button" className={authMode === "login" ? "active" : ""} onClick={() => setAuthMode("login")}>Đăng nhập</button>
                <button type="button" className={authMode === "register" ? "active" : ""} onClick={() => { setAuthMode(null); router.push("/register"); }}>Đăng ký</button>
              </div>
              <button className="landing-auth-close" type="button" ref={authCloseRef} aria-label="Đóng" onClick={closeAuth}>
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>
            <p className="landing-auth-label">{authMode === "login" ? "CHÀO MỪNG TRỞ LẠI" : "BẮT ĐẦU CÙNG DIGIX"}</p>
            <h2 id="landing-auth-heading">{authMode === "login" ? "Đăng nhập tài khoản" : "Đăng ký tài khoản"}</h2>
            {authMode === "login" ? (
              <>
                <p>Bạn sẽ được chuyển đến trang đăng nhập an toàn của DigiX.</p>
                <button className="landing-auth-primary" type="button" onClick={() => void signIn("keycloak", { callbackUrl: "/dashboard" })}>
                  Tiếp tục đăng nhập
                </button>
              </>
            ) : (
              <>
                <p>Tính năng tự đăng ký chưa được bật. Vui lòng liên hệ quản trị viên để được cấp tài khoản và quyền truy cập doanh nghiệp.</p>
                <button className="landing-auth-primary" type="button" onClick={() => setAuthMode("login")}>
                  Đã có tài khoản? Đăng nhập
                </button>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
