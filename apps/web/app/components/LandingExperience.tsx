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
import Link from "next/link";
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

const productPillars = [
  {
    tier: "Tầng 1 · Lõi dịch vụ",
    title: "Kiến trúc tách lớp & An toàn đa doanh nghiệp",
    description:
      "Định danh đăng nhập một lần qua Keycloak, định tuyến APISIX Gateway, cách ly dữ liệu theo doanh nghiệp, lưu tệp S3 SeaweedFS, quét ClamAV và nhật ký kiểm toán.",
    icon: "shield",
  },
  {
    tier: "Tầng 2 · Không gian H-P-D-I",
    title: "Thiết kế & Vận hành ứng dụng",
    description:
      "Thiết kế trang, bố cục 1–2 cột, biểu mẫu, bảng dữ liệu và phân quyền theo vai trò; xuất bản phiên bản ứng dụng nội bộ ngay trên trình duyệt.",
    icon: "layers",
  },
  {
    tier: "Tầng 3 · Danh mục ERP / CRM",
    title: "Mô-đun lắp ghép linh hoạt",
    description:
      "Bật tắt chức năng Vật tư, Yêu cầu mua hàng, Tồn kho tối giản, Khách hàng, Cơ hội bán hàng hoặc quy trình Nhân sự · Chấm công · Tiền lương.",
    icon: "grid",
  },
  {
    tier: "Tự động hóa có kiểm soát",
    title: "Workflow & Trợ lý AI nội bộ",
    description:
      "Điều phối luồng duyệt bền vững với Flowable BPMN và trợ lý tra cứu tri thức theo quyền ứng dụng; tắt AI không làm gián đoạn vận hành.",
    icon: "spark",
  },
] as const;

const techStack = [
  "Next.js · Auth.js",
  "NestJS · PostgreSQL",
  "Keycloak OIDC",
  "APISIX Gateway",
  "Flowable BPMN",
  "SeaweedFS · ClamAV",
];

const caseStudies = [
  {
    tag: "ERP Tối giản",
    code: "erp-mua-hang",
    title: "Vật tư & Mua hàng",
    summary:
      "Lắp ghép quy trình đề xuất mua sắm nội bộ, phê duyệt đa vai trò và cập nhật nhập kho trên cùng một không gian H-P-D-I.",
    highlights: [
      "Tính năng: Vật tư, Yêu cầu mua, Tồn kho",
      "Vai trò tách bạch: Người mua · Người duyệt · Thủ kho · Người xuất bản",
      "Chặn tự duyệt và lưu vết lịch sử chứng từ",
    ],
  },
  {
    tag: "CRM Kinh doanh",
    code: "crm-kinh-doanh",
    title: "Khách hàng & Cơ hội bán hàng",
    summary:
      "Tối ưu cho đội ngũ kinh doanh quản lý hồ sơ khách hàng và theo dõi tiến độ cơ hội trên giao diện bố cục 2 cột trực quan.",
    highlights: [
      "Tính năng: Hồ sơ khách hàng, Cơ hội bán hàng",
      "Giao diện kết hợp bảng danh sách & biểu mẫu tạo nhanh",
      "Dữ liệu và quyền truy cập cách ly hoàn toàn theo doanh nghiệp",
    ],
  },
  {
    tag: "Ứng dụng Lắp ghép",
    code: "ung-dung-tich-hop",
    title: "Kết hợp ERP + CRM & Nghỉ phép",
    summary:
      "Kết hợp danh mục khách hàng, cơ hội với vật tư hoặc luồng duyệt nghỉ phép hai cấp Quản lý → Nhân sự theo đặc thù doanh nghiệp.",
    highlights: [
      "Kết hợp mô-đun CRM và ERP không cần sửa mã nguồn lõi",
      "Hỗ trợ luồng duyệt đa cấp Quản lý → Nhân sự (không tự duyệt)",
      "Sẵn sàng mở rộng qua hợp đồng API có phiên bản",
    ],
  },
];

function PillarIcon({ kind }: { kind: (typeof productPillars)[number]["icon"] }) {
  if (kind === "shield") {
    return (
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        <path d="m9 12 2 2 4-4" />
      </svg>
    );
  }
  if (kind === "layers") {
    return (
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <polygon points="12 2 2 7 12 12 22 7 12 2" />
        <polyline points="2 17 12 22 22 17" />
        <polyline points="2 12 12 17 22 12" />
      </svg>
    );
  }
  if (kind === "grid") {
    return (
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
        <rect x="14" y="14" width="7" height="7" rx="1.5" />
      </svg>
    );
  }
  return (
    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3v3" />
      <path d="M12 18v3" />
      <path d="m4.93 4.93 2.12 2.12" />
      <path d="m16.95 16.95 2.12 2.12" />
      <path d="M3 12h3" />
      <path d="M18 12h3" />
      <circle cx="12" cy="12" r="4" />
    </svg>
  );
}

type AuthMode = "login" | "register";

export default function LandingExperience({ initialAuth }: { initialAuth?: AuthMode }) {
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeSection, setActiveSection] = useState("#home");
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
              {navigation.map((item) => (
                <a
                  key={item.href}
                  className={activeSection === item.href ? "active" : ""}
                  href={item.href}
                  onClick={() => setActiveSection(item.href)}
                >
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
                {navigation.map((item) => (
                  <a
                    key={item.href}
                    className={activeSection === item.href ? "active" : ""}
                    href={item.href}
                    onClick={() => {
                      setActiveSection(item.href);
                      setMenuOpen(false);
                    }}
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

        <section className="landing-detail landing-products" id="product" aria-labelledby="landing-product-heading">
          <p className="landing-section-label">SẢN PHẨM &amp; KIẾN TRÚC DX-OS LAB</p>
          <h2 id="landing-product-heading">Lắp ghép ứng dụng ERP/CRM vừa đủ nhu cầu trên một lõi dùng chung</h2>
          <p className="landing-section-lead">
            Mỗi doanh nghiệp tự chọn tính năng nghiệp vụ, cấu hình dữ liệu, vai trò và quy trình theo không gian
            làm việc <strong>H-P-D-I</strong> (Con người số · Quy trình số · Dữ liệu số · Trí tuệ số) mà không cần sửa mã nguồn lõi.
          </p>

          <div className="landing-product-grid">
            {productPillars.map((pillar) => (
              <article className="landing-product-card" key={pillar.title}>
                <div className="landing-product-icon">
                  <PillarIcon kind={pillar.icon} />
                </div>
                <span className="landing-product-tier">{pillar.tier}</span>
                <h3>{pillar.title}</h3>
                <p>{pillar.description}</p>
              </article>
            ))}
          </div>

          <div className="landing-stack-strip" aria-label="Công nghệ nền tảng">
            <span className="landing-stack-label">Hạ tầng chuẩn hóa</span>
            <ul className="landing-stack-list">
              {techStack.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        </section>

        <section className="landing-detail landing-case-studies" id="case-studies" aria-labelledby="landing-cases-heading">
          <p className="landing-section-label">DỰ ÁN TIÊU BIỂU</p>
          <h2 id="landing-cases-heading">Một nền tảng — nhiều ứng dụng vận hành độc lập theo từng tenant</h2>
          <p className="landing-section-lead landing-section-lead--dark">
            Cùng một bản triển khai DigiX Lab cho phép nhiều doanh nghiệp hoặc phòng ban lắp ghép các bộ ứng dụng
            khác nhau, cách ly hoàn toàn dữ liệu, giao diện và phân quyền.
          </p>

          <div className="landing-cases-grid">
            {caseStudies.map((item) => (
              <article className="landing-case-card" key={item.code}>
                <div className="landing-case-top">
                  <span className="landing-case-tag">{item.tag}</span>
                  <code className="landing-case-code">{item.code}</code>
                </div>
                <h3>{item.title}</h3>
                <p>{item.summary}</p>
                <ul className="landing-case-list">
                  {item.highlights.map((highlight) => (
                    <li key={highlight}>{highlight}</li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </section>

        <section className="landing-detail landing-contact" id="contact" aria-labelledby="landing-contact-heading">
          <div className="landing-contact-grid">
            <div className="landing-contact-copy">
              <p className="landing-section-label">BẮT ĐẦU &amp; LIÊN HỆ</p>
              <h2 id="landing-contact-heading">Sẵn sàng cấu hình không gian làm việc cho doanh nghiệp của bạn?</h2>
              <p>
                Khởi tạo không gian doanh nghiệp mới, yêu cầu tham gia tenant có sẵn hoặc đăng nhập bằng tài khoản
                Keycloak OIDC để trải nghiệm Thiết kế ứng dụng và không gian vận hành.
              </p>
              <div className="landing-contact-actions">
                <button className="landing-contact-primary" type="button" onClick={() => router.push("/register?type=tenant")}>
                  Đăng ký doanh nghiệp
                </button>
                <button className="landing-contact-secondary" type="button" onClick={() => openAuth("login")}>
                  Đăng nhập hệ thống
                </button>
              </div>
            </div>

            <aside className="landing-contact-panel" aria-label="Thông tin dự án DigiX Lab">
              <h3>Thông tin &amp; Tài nguyên dự án</h3>
              <dl className="landing-contact-meta">
                <div>
                  <dt>Nền tảng</dt>
                  <dd>DigiX Lab · Phần mềm nguồn mở (Apache-2.0)</dd>
                </div>
                <div>
                  <dt>Mã nguồn &amp; Báo lỗi</dt>
                  <dd>
                    <a href="https://github.com/open-digix/open-digix/issues" target="_blank" rel="noreferrer">
                      github.com/open-digix/open-digix
                    </a>
                  </dd>
                </div>
                <div>
                  <dt>Tham gia không gian có sẵn</dt>
                  <dd>
                    <Link href="/register?type=join">Gửi yêu cầu tham gia tenant</Link>
                  </dd>
                </div>
                <div>
                  <dt>Quy định &amp; Kiểm tra hệ thống</dt>
                  <dd className="landing-contact-links">
                    <Link href="/dieu-khoan">Điều khoản &amp; Bảo mật</Link>
                    <span aria-hidden="true">·</span>
                    <Link href="/status">Trạng thái dịch vụ</Link>
                  </dd>
                </div>
              </dl>
            </aside>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="landing-footer-inner">
          <div className="landing-footer-brand">
            <a className="landing-logo" href="#home" aria-label="Về đầu trang DigiX">
              <Image src="/digix-logo.svg" alt="" width={40} height={40} />
            </a>
            <div>
              <strong>DigiX Lab</strong>
              <p>Nền tảng cấu hình ứng dụng doanh nghiệp và quy trình vận hành.</p>
            </div>
          </div>

          <nav className="landing-footer-nav" aria-label="Liên kết chân trang">
            <a href="#home">Trang chủ</a>
            <a href="#product">Sản phẩm</a>
            <a href="#case-studies">Dự án tiêu biểu</a>
            <Link href="/register">Đăng ký</Link>
            <Link href="/dieu-khoan">Điều khoản</Link>
            <Link href="/status">Trạng thái</Link>
          </nav>

          <p className="landing-footer-copy">© 2026 DigiX Lab · Giấy phép Apache-2.0</p>
        </div>
      </footer>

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
