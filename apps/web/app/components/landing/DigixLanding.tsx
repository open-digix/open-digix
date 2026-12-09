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

import type React from "react";
import { useEffect, useRef } from "react";
import { startLanding } from "./landing-runtime";

export interface DigixLandingProps {
  onLogin: () => void;
  signinRef?: React.RefObject<HTMLButtonElement | null>;
}

const cssDelay = (d: string): React.CSSProperties =>
  ({ "--d": d }) as React.CSSProperties;

const cssHeaderDelay = (hd: string): React.CSSProperties =>
  ({ "--hd": hd }) as React.CSSProperties;

function MockWindow({ active }: { active?: string }) {
  return (
    <div className="mock" data-active={active}>
      <div className="chrome">
        <i />
        <i />
        <i />
        <span>Công ty DigiX</span>
      </div>
      <div className="screens">
        <div className="screen" data-s="1">
          <div className="sh">
            Thành viên
            <span className="btnm">+ Mời</span>
          </div>
          <div className="row">
            <span className="av" style={{ background: "#2dd4bf" }}>
              L
            </span>
            <span className="nm">Lan</span>
            <span className="chip hi">Quản trị</span>
          </div>
          <div className="row">
            <span className="av" style={{ background: "#60a5fa" }}>
              M
            </span>
            <span className="nm">Minh</span>
            <span className="chip">Quản lý</span>
          </div>
          <div className="row">
            <span className="av" style={{ background: "#f59e0b" }}>
              H
            </span>
            <span className="nm">Hà</span>
            <span className="chip">Nhân viên</span>
          </div>
          <div className="row">
            <span className="av" style={{ background: "#a78bfa" }}>
              T
            </span>
            <span className="nm">Tú</span>
            <span className="chip">Nhân viên</span>
          </div>
        </div>
        <div className="screen" data-s="2">
          <div className="sh">
            Chức năng
            <span className="muted">5 đang bật</span>
          </div>
          <div className="mods">
            <div className="mod on">
              <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="9" cy="8" r="3.2" />
                <path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5" />
                <circle cx="17" cy="9" r="2.4" />
                <path d="M15.8 14.2c2.4.2 4.1 1.8 4.7 4.8" />
              </svg>
              <span>Nhân sự</span>
              <i className="tg" />
            </div>
            <div className="mod on">
              <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="8.5" />
                <path d="M12 7.5V12l3 2" />
              </svg>
              <span>Chấm công</span>
              <i className="tg" />
            </div>
            <div className="mod on">
              <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="3.5" y="5" width="17" height="15" rx="2.5" />
                <path d="M3.5 10h17M8 3v4M16 3v4" />
                <path d="M8 14h3" />
              </svg>
              <span>Lịch ca</span>
              <i className="tg" />
            </div>
            <div className="mod on">
              <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="3" y="6" width="18" height="12" rx="2.5" />
                <circle cx="12" cy="12" r="2.6" />
                <path d="M6.5 9.5v5M17.5 9.5v5" />
              </svg>
              <span>Tiền lương</span>
              <i className="tg" />
            </div>
            <div className="mod">
              <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="9" r="3.5" />
                <path d="M5 20c.9-3.7 3.6-5.8 7-5.8s6.1 2.1 7 5.8" />
                <path d="M18 4.5l1.5 1.5 3-3" />
              </svg>
              <span>Khách hàng</span>
              <i className="tg" />
            </div>
            <div className="mod">
              <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5z" />
                <path d="M3.5 7.5 12 12l8.5-4.5M12 12v9" />
              </svg>
              <span>Kho</span>
              <i className="tg" />
            </div>
            <div className="mod">
              <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 3 3 8l9 5 9-5z" />
                <path d="m3 12.5 9 5 9-5" />
                <path d="m3 16.5 9 5 9-5" />
              </svg>
              <span>Vật tư</span>
              <i className="tg" />
            </div>
            <div className="mod on">
              <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M3 4h2.5l2.2 11h10.6l2-7.5H7" />
                <circle cx="9.5" cy="19" r="1.4" />
                <circle cx="16.5" cy="19" r="1.4" />
              </svg>
              <span>Mua hàng</span>
              <i className="tg" />
            </div>
          </div>
        </div>
        <div className="screen" data-s="3">
          <div className="sh">
            <span className="chip">Bản nháp</span>
            <span className="muted2">Ứng dụng Chấm công</span>
            <span className="btnm pri">Xuất bản</span>
          </div>
          <div className="pick">
            <ul className="opts">
              <li className="on">
                <i className="cb">
                  <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="m5 12.5 4.5 4.5L19 7.5" />
                  </svg>
                </i>
                Danh sách nhân viên
              </li>
              <li className="on">
                <i className="cb">
                  <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="m5 12.5 4.5 4.5L19 7.5" />
                  </svg>
                </i>
                Lịch ca
              </li>
              <li className="on">
                <i className="cb">
                  <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="m5 12.5 4.5 4.5L19 7.5" />
                  </svg>
                </i>
                Bảng công
              </li>
              <li className="on">
                <i className="cb">
                  <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="m5 12.5 4.5 4.5L19 7.5" />
                  </svg>
                </i>
                Đề nghị sửa công
              </li>
              <li className="">
                <i className="cb" />
                Phiếu lương
              </li>
              <li className="">
                <i className="cb" />
                Báo cáo
              </li>
            </ul>
            <div className="prev">
              <div className="pv-h">
                <i />
                Chấm công
              </div>
              <div className="pv-i">Danh sách nhân viên</div>
              <div className="pv-i cur">Lịch ca</div>
              <div className="pv-i">Bảng công</div>
              <div className="pv-i">Đề nghị sửa công</div>
            </div>
          </div>
        </div>
        <div className="screen" data-s="4">
          <div className="sh">
            Đề nghị sửa công
            <span className="muted">Hôm nay</span>
          </div>
          <div className="flowl">
            <div className="nd done">
              <svg className="ic s" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m5 12.5 4.5 4.5L19 7.5" />
              </svg>
              <span>Nhân viên gửi</span>
            </div>
            <i className="ln2" />
            <div className="nd now">
              <span className="pulse" />
              <span>Quản lý duyệt</span>
            </div>
            <i className="ln2" />
            <div className="nd">
              <span className="dot" />
              <span>Ghi vào bảng công</span>
            </div>
          </div>
          <div className="week">
            <div className="d">
              <span>T2</span>
              <i className="a" />
            </div>
            <div className="d">
              <span>T3</span>
              <i className="a" />
            </div>
            <div className="d">
              <span>T4</span>
              <i className="b" />
            </div>
            <div className="d">
              <span>T5</span>
              <i className="a" />
            </div>
            <div className="d">
              <span>T6</span>
              <i className="b" />
            </div>
            <div className="d">
              <span>T7</span>
              <i className="" />
            </div>
            <div className="d">
              <span>CN</span>
              <i className="" />
            </div>
          </div>
          <div className="ai">
            <svg className="ic s" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 3.5 13.8 9l5.7 1.9-5.7 1.9L12 18.5l-1.8-5.7-5.7-1.9L10.2 9z" />
              <path d="M19 3v3M17.5 4.5h3" />
            </svg>
            <span>Gợi ý: thứ Bảy còn trống 2 ca. Cần người xác nhận.</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function DxosStackSvg({ titleId }: { titleId: string }) {
  return (
    <svg className="stack" viewBox="20 40 520 400" role="img" aria-labelledby={titleId}>
      <title id={titleId}>
        Mô hình DX-OS ba tầng: tầng 1 lõi dùng chung ở dưới cùng, tầng 2 không gian lắp ghép ở giữa, tầng 3 chức năng lắp thêm ở trên cùng
      </title>
      <line x1="190" y1="230" x2="190" y2="168" className="link" />
      <line x1="190" y1="338" x2="190" y2="276" className="link" />
      <g className="slab" data-t="1">
        <polygon points="40,351 190,426 190,446 40,371" fill="#0b2742" />
        <polygon points="340,351 190,426 190,446 340,371" fill="#0e3152" />
        <polygon className="face" points="190,276 340,351 190,426 40,351" fill="#123a5c" stroke="#2dd4bf" strokeOpacity=".55" strokeWidth="1.2" />
        <polygon points="190,298 296,351 190,404 84,351" fill="none" stroke="#2dd4bf" strokeOpacity=".5" strokeDasharray="5 6" />
        <circle cx="190" cy="351" r="9" fill="#2dd4bf" fillOpacity=".85" />
        <line x1="348" y1="351" x2="380" y2="351" stroke="#2dd4bf" strokeOpacity=".6" strokeWidth="1.2" />
        <text x="388" y="345" className="tn">Tầng 1</text>
        <text x="388" y="367" className="tl">Lõi dùng chung</text>
      </g>
      <g className="slab" data-t="2">
        <polygon points="40,243 190,318 190,338 40,263" fill="#0e3f4a" />
        <polygon points="340,243 190,318 190,338 340,263" fill="#124e59" />
        <polygon className="face" points="190,168 340,243 190,318 40,243" fill="#17606b" stroke="#2dd4bf" strokeOpacity=".55" strokeWidth="1.2" />
        <polygon points="154,198 224,233 184,253 114,218" fill="#ffffff" fillOpacity=".14" stroke="#ffffff" strokeOpacity=".45" />
        <polygon points="232,220 282,245 242,265 192,240" fill="#ffffff" fillOpacity=".1" stroke="#ffffff" strokeOpacity=".35" />
        <line x1="348" y1="243" x2="380" y2="243" stroke="#2dd4bf" strokeOpacity=".6" strokeWidth="1.2" />
        <text x="388" y="237" className="tn">Tầng 2</text>
        <text x="388" y="259" className="tl">Không gian lắp ghép</text>
      </g>
      <g className="slab" data-t="3">
        <polygon points="40,135 190,210 190,230 40,155" fill="#0d7f75" />
        <polygon points="340,135 190,210 190,230 340,155" fill="#109488" />
        <polygon className="face" points="190,60 340,135 190,210 40,135" fill="#22b8a6" stroke="#2dd4bf" strokeOpacity=".55" strokeWidth="1.2" />
        <polygon points="190,96 224,113 190,130 156,113" fill="#ffffff" fillOpacity="0.28" />
        <polygon points="146,118 180,135 146,152 112,135" fill="#ffffff" fillOpacity="0.9" />
        <polygon points="234,118 268,135 234,152 200,135" fill="#ffffff" fillOpacity="0.28" />
        <polygon points="190,140 224,157 190,174 156,157" fill="#ffffff" fillOpacity="0.28" />
        <line x1="348" y1="135" x2="380" y2="135" stroke="#2dd4bf" strokeOpacity=".6" strokeWidth="1.2" />
        <text x="388" y="129" className="tn">Tầng 3</text>
        <text x="388" y="151" className="tl">Chức năng lắp thêm</text>
      </g>
    </svg>
  );
}

function KitList({ ariaHidden }: { ariaHidden?: boolean }) {
  return (
    <ul aria-hidden={ariaHidden}>
      <li>
        <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="9" cy="8" r="3.2" />
          <path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5" />
          <circle cx="17" cy="9" r="2.4" />
          <path d="M15.8 14.2c2.4.2 4.1 1.8 4.7 4.8" />
        </svg>
        <b>Nhân sự</b>
        <span>Hồ sơ, hợp đồng</span>
      </li>
      <li>
        <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 7.5V12l3 2" />
        </svg>
        <b>Chấm công</b>
        <span>Giờ vào ra, sửa công</span>
      </li>
      <li>
        <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3.5" y="5" width="17" height="15" rx="2.5" />
          <path d="M3.5 10h17M8 3v4M16 3v4" />
          <path d="M8 14h3" />
        </svg>
        <b>Lịch ca</b>
        <span>Phân ca, lịch của tôi</span>
      </li>
      <li>
        <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="6" width="18" height="12" rx="2.5" />
          <circle cx="12" cy="12" r="2.6" />
          <path d="M6.5 9.5v5M17.5 9.5v5" />
        </svg>
        <b>Tiền lương</b>
        <span>Công thức, phiếu lương</span>
      </li>
      <li>
        <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="9" r="3.5" />
          <path d="M5 20c.9-3.7 3.6-5.8 7-5.8s6.1 2.1 7 5.8" />
          <path d="M18 4.5l1.5 1.5 3-3" />
        </svg>
        <b>Khách hàng</b>
        <span>Liên hệ, cơ hội bán</span>
      </li>
      <li>
        <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5z" />
          <path d="M3.5 7.5 12 12l8.5-4.5M12 12v9" />
        </svg>
        <b>Kho</b>
        <span>Nhập kho, xem tồn</span>
      </li>
      <li>
        <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 3 3 8l9 5 9-5z" />
          <path d="m3 12.5 9 5 9-5" />
          <path d="m3 16.5 9 5 9-5" />
        </svg>
        <b>Vật tư</b>
        <span>Danh mục vật tư</span>
      </li>
      <li>
        <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 4h2.5l2.2 11h10.6l2-7.5H7" />
          <circle cx="9.5" cy="19" r="1.4" />
          <circle cx="16.5" cy="19" r="1.4" />
        </svg>
        <b>Mua hàng</b>
        <span>Đề nghị, duyệt</span>
      </li>
      <li>
        <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 3 5 6v5.5c0 4.3 2.9 7.8 7 9.5 4.1-1.7 7-5.2 7-9.5V6z" />
          <path d="m9 12 2.2 2.2L15.5 10" />
        </svg>
        <b>Tệp an toàn</b>
        <span>Quét virus, theo quyền</span>
      </li>
      <li>
        <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 3.5 13.8 9l5.7 1.9-5.7 1.9L12 18.5l-1.8-5.7-5.7-1.9L10.2 9z" />
          <path d="M19 3v3M17.5 4.5h3" />
        </svg>
        <b>Trợ lý AI</b>
        <span>Gợi ý, người xác nhận</span>
      </li>
    </ul>
  );
}

export default function DigixLanding({ onLogin, signinRef }: DigixLandingProps) {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const prevBg = document.body.style.background;
    document.body.style.background = "#071b2c";
    const root = rootRef.current;
    const stop = root ? startLanding(root, { onLogin }) : undefined;
    return () => {
      stop?.();
      document.body.style.background = prevBg;
    };
  }, [onLogin]);

  return (
    <div className="dx-landing js" ref={rootRef}>
      <canvas id="bg" aria-hidden="true" />
      <canvas id="fg" aria-hidden="true" />
      <main>
        <header className="top" style={cssHeaderDelay("4.38s")}>
          <a className="logo" href="#" data-home="" aria-label="DigiX, về trang đầu">
            <svg viewBox="0 0 512 512" aria-hidden="true">
              <path d="M136 120H200L240 200V232H208L136 160Z" fill="#112B45" />
              <path d="M376 120V184L296 240H264V208L336 120Z" fill="#0d9488" />
              <path d="M376 392H312L272 312V280H304L376 352Z" fill="#112B45" />
              <path d="M136 392V328L216 272H248V304L176 392Z" fill="#112B45" />
            </svg>
          </a>
          <nav className="nav" aria-label="Điều hướng chính">
            <a href="#hpdi" data-frame="0" className="on">H-P-D-I</a>
            <a href="#dxos" data-frame="1">DX-OS</a>
            <a href="#digix" data-frame="2">Sản phẩm</a>
            <a href="#lienhe" data-frame="3">Liên hệ</a>
          </nav>
          <button
            className="signin"
            type="button"
            ref={signinRef}
            onClick={onLogin}
          >
            Đăng nhập
          </button>
        </header>

        <section className="intro" id="intro" aria-labelledby="slogan">
          <div className="brand pop" style={cssDelay("4.08s")}>
            <svg viewBox="120 104 272 304" aria-hidden="true">
              <path d="M136 120H200L240 200V232H208L136 160Z" fill="#fff" />
              <path d="M376 120V184L296 240H264V208L336 120Z" fill="#2DD4BF" />
              <path d="M376 392H312L272 312V280H304L376 352Z" fill="#fff" />
              <path d="M136 392V328L216 272H248V304L176 392Z" fill="#fff" />
            </svg>
            DigiX
          </div>
          <h1 className="slogan" id="slogan">
            <span className="ln">
              <span>
                <span className="w" style={cssDelay("0.30s")}>Một</span>{" "}
                <span className="w" style={cssDelay("0.30s")}>Nền</span>{" "}
                <span className="w" style={cssDelay("0.30s")}>Tảng,</span>
              </span>
            </span>
            <span className="ln">
              <span>
                <span className="w" style={cssDelay("1.15s")}>Vạn</span>{" "}
                <span className="w" style={cssDelay("1.15s")}>Tiềm</span>{" "}
                <span className="w" style={cssDelay("1.15s")}>Năng</span>
              </span>
            </span>
          </h1>
          <p className="lede">
            <span className="fw" style={cssDelay("2.45s")}>Nền</span>{" "}
            <span className="fw" style={cssDelay("2.51s")}>tảng</span>{" "}
            <span className="fw" style={cssDelay("2.57s")}>mã</span>{" "}
            <span className="fw" style={cssDelay("2.63s")}>nguồn</span>{" "}
            <span className="fw" style={cssDelay("2.69s")}>mở</span>{" "}
            <span className="fw" style={cssDelay("2.75s")}>giúp</span>{" "}
            <span className="fw" style={cssDelay("2.81s")}>doanh</span>{" "}
            <span className="fw" style={cssDelay("2.87s")}>nghiệp</span>{" "}
            <span className="fw" style={cssDelay("2.93s")}>tự</span>{" "}
            <span className="fw" style={cssDelay("2.99s")}>lắp</span>{" "}
            <span className="fw" style={cssDelay("3.05s")}>các</span>{" "}
            <span className="fw" style={cssDelay("3.11s")}>ứng</span>{" "}
            <span className="fw" style={cssDelay("3.17s")}>dụng</span>{" "}
            <span className="fw" style={cssDelay("3.23s")}>quản</span>{" "}
            <span className="fw" style={cssDelay("3.29s")}>lý</span>{" "}
            <span className="fw" style={cssDelay("3.35s")}>một</span>{" "}
            <span className="fw" style={cssDelay("3.41s")}>cách</span>{" "}
            <span className="fw" style={cssDelay("3.47s")}>dễ</span>{" "}
            <span className="fw" style={cssDelay("3.53s")}>dàng.</span>
          </p>
          <div className="acts pop" style={cssDelay("4.38s")}>
            <button className="btn pri" type="button" id="explore">
              Tìm hiểu DigiX
            </button>
            <button className="btn sec" type="button" data-frame-go="2">
              Xem sản phẩm
            </button>
          </div>
        </section>

        <div className="frame" id="hpdi" data-frame="0">
          <section className="hero" aria-labelledby="h-0">
            <div className="stage">
              <div className="copy">
                <div className="ln" style={cssDelay(".05s")}>
                  <div className="eyebrow">
                    <i aria-hidden="true" />
                    Công nghệ lõi
                  </div>
                </div>
                <h2 className="h1" id="h-0">
                  <span className="ln">
                    <span style={cssDelay(".15s")}>H-P-D-I</span>
                  </span>
                  <span className="ln">
                    <span style={cssDelay(".27s")}>Bốn trụ cột vận hành</span>
                  </span>
                </h2>
                <div className="ln">
                  <p className="sub" style={cssDelay(".42s")}>
                    Con người, Quy trình, Dữ liệu, Trí tuệ: bốn câu hỏi mọi doanh nghiệp cần trả lời rõ. DigiX đặt cả bốn vào một nền tảng.
                  </p>
                </div>
                <div className="ln">
                  <button className="cta" type="button" data-go="0" style={cssDelay(".56s")}>
                    Bắt đầu
                  </button>
                </div>
              </div>
              <div className="scene">
                <button className="wing" type="button" data-i="0" data-go="0" aria-label="Xem phần Con người" />
                <button className="wing" type="button" data-i="1" data-go="1" aria-label="Xem phần Trí tuệ" />
                <button className="wing" type="button" data-i="2" data-go="2" aria-label="Xem phần Dữ liệu" />
                <button className="wing" type="button" data-i="3" data-go="3" aria-label="Xem phần Quy trình" />
              </div>
            </div>
          </section>
          <section className="part" data-piece="0" aria-labelledby="t-0-0">
            <div className="in">
              <div className="letter" aria-hidden="true">H</div>
              <div>
                <h2 id="t-0-0">Con người</h2>
                <p>Ai làm việc gì, ai duyệt, việc nào đang chờ mình: mỗi người thấy rõ phần việc của mình.</p>
                <ul>
                  <li>Đăng nhập một lần bằng tài khoản của công ty.</li>
                  <li>Chia vai trò và quyền: mỗi người chỉ thấy và làm đúng phần việc được giao.</li>
                  <li>Giao việc và duyệt theo từng bước, ai đang chờ duyệt đều thấy ngay.</li>
                  <li>Mọi thay đổi đều ghi lại ai làm và làm lúc nào.</li>
                </ul>
              </div>
            </div>
          </section>
          <section className="part" data-piece="3" aria-labelledby="t-0-3">
            <div className="in">
              <div className="letter" aria-hidden="true">P</div>
              <div>
                <h2 id="t-0-3">Quy trình</h2>
                <p>Công việc đi theo các bước rõ ràng, mỗi hồ sơ biết mình đang ở đâu.</p>
                <ul>
                  <li>Mỗi bước có điều kiện và kết quả rõ ràng.</li>
                  <li>Hồ sơ đi từ bước này sang bước khác, không thất lạc.</li>
                  <li>Sửa quy trình ở bản nháp, xong mới áp dụng.</li>
                  <li>Ai cần duyệt ở bước nào đều được báo.</li>
                </ul>
              </div>
            </div>
          </section>
          <section className="part right" data-piece="2" aria-labelledby="t-0-2">
            <div className="in">
              <div className="letter" aria-hidden="true">D</div>
              <div>
                <h2 id="t-0-2">Dữ liệu</h2>
                <p>Mọi ứng dụng dùng chung một kho dữ liệu, nhập một lần là dùng được ở mọi nơi.</p>
                <ul>
                  <li>Dữ liệu của mỗi doanh nghiệp được tách riêng.</li>
                  <li>Biết số liệu lấy từ đâu và cập nhật lúc nào.</li>
                  <li>Tệp đính kèm được quét virus trước khi lưu.</li>
                  <li>Có lịch sử thay đổi để xem lại khi cần.</li>
                </ul>
              </div>
            </div>
          </section>
          <section className="part right" data-piece="1" aria-labelledby="t-0-1">
            <div className="in">
              <div className="letter" aria-hidden="true">I</div>
              <div>
                <h2 id="t-0-1">Trí tuệ</h2>
                <p>Trợ lý AI giúp tìm và gợi ý nhanh hơn, còn quyết định cuối cùng vẫn là của con người.</p>
                <ul>
                  <li>Trả lời dựa trên dữ liệu bạn được phép xem, có ghi rõ nguồn.</li>
                  <li>Chỉ gợi ý: không tự duyệt, không tự cấp quyền.</li>
                  <li>Không tự gửi dữ liệu của công ty ra ngoài.</li>
                  <li>Mặc định đang tắt, doanh nghiệp bật khi cần.</li>
                </ul>
              </div>
            </div>
          </section>
        </div>

        <div className="frame" id="dxos" data-frame="1">
          <section className="hero" aria-labelledby="h-1">
            <div className="stage">
              <div className="copy">
                <div className="ln" style={cssDelay(".05s")}>
                  <div className="eyebrow">
                    <i aria-hidden="true" />
                    Công nghệ lõi
                  </div>
                </div>
                <h2 className="h1" id="h-1">
                  <span className="ln">
                    <span style={cssDelay(".15s")}>DX-OS</span>
                  </span>
                  <span className="ln">
                    <span style={cssDelay(".27s")}>Lõi doanh nghiệp số</span>
                  </span>
                </h2>
                <div className="ln">
                  <p className="sub" style={cssDelay(".42s")}>
                    DX-OS là hệ điều hành doanh nghiệp số, nhưng không phải hệ điều hành máy tính: đó là cách tổ chức doanh nghiệp gọn nhẹ, một lõi dùng chung, các chức năng lắp vào khi cần.
                  </p>
                </div>
                <div className="ln">
                  <button className="cta" type="button" data-tier-go="1" style={cssDelay(".56s")}>
                    Xem từng tầng
                  </button>
                </div>
              </div>
              <div className="stackwrap">
                <DxosStackSvg titleId="stk-h" />
              </div>
            </div>
          </section>
          <section className="tiers" aria-label="Ba tầng của DX-OS">
            <div className="tiers-in">
              <div className="tiers-vis">
                <DxosStackSvg titleId="stk-s" />
                <p className="flow">Dữ liệu đi từ dưới lên, chỉ qua cổng kiểm soát của tầng 1.</p>
              </div>
              <div className="tiers-txt">
                <article className="tier" data-tier="1" aria-labelledby="tier-1">
                  <div className="tnum" aria-hidden="true">1</div>
                  <h3 id="tier-1">
                    <span>Tầng 1</span>Lõi dùng chung
                  </h3>
                  <p>Nền móng của cả hệ thống: những dịch vụ ứng dụng nào cũng cần thì làm một lần, mọi ứng dụng dùng chung.</p>
                  <ul>
                    <li>Đăng nhập một lần cho mọi ứng dụng.</li>
                    <li>Một cổng kiểm soát mọi yêu cầu đi vào hệ thống.</li>
                    <li>Kho dữ liệu, kho tệp có quét virus.</li>
                    <li>Bộ chạy quy trình duyệt và sổ ghi lại mọi thay đổi.</li>
                  </ul>
                  <p className="bound">
                    <b>Ranh giới:</b> Tầng này không có màn hình nghiệp vụ, và quyền của người dùng luôn được kiểm tra lại ở bên trong.
                  </p>
                </article>
                <article className="tier" data-tier="2" aria-labelledby="tier-2">
                  <div className="tnum" aria-hidden="true">2</div>
                  <h3 id="tier-2">
                    <span>Tầng 2</span>Không gian lắp ghép
                  </h3>
                  <p>Nơi doanh nghiệp tự dựng giao diện và làm việc hằng ngày trên các ứng dụng của mình.</p>
                  <ul>
                    <li>Chọn trang, bố cục và thành phần có sẵn.</li>
                    <li>Mỗi người chỉ thấy phần mình được phép.</li>
                    <li>Làm ở bản nháp, kiểm tra xong mới xuất bản.</li>
                    <li>Không gian làm việc theo bốn trụ cột H-P-D-I.</li>
                  </ul>
                  <p className="bound">
                    <b>Ranh giới:</b> Tầng này chỉ lấy dữ liệu qua cổng kiểm soát, không đọc thẳng vào kho.
                  </p>
                </article>
                <article className="tier" data-tier="3" aria-labelledby="tier-3">
                  <div className="tnum" aria-hidden="true">3</div>
                  <h3 id="tier-3">
                    <span>Tầng 3</span>Chức năng lắp thêm
                  </h3>
                  <p>Các chức năng nghiệp vụ có sẵn. Doanh nghiệp cần gì thì bật cái đó.</p>
                  <ul>
                    <li>Nhân sự, chấm công, tiền lương.</li>
                    <li>Khách hàng, kho, vật tư, đề nghị mua hàng.</li>
                    <li>Thêm chức năng mới không phải làm lại đăng nhập hay phân quyền.</li>
                  </ul>
                  <p className="bound">
                    <b>Ranh giới:</b> Không chức năng nào đọc được dữ liệu của công ty khác.
                  </p>
                </article>
              </div>
            </div>
          </section>
        </div>

        <div className="frame" id="digix" data-frame="2">
          <section className="hero" aria-labelledby="h-2">
            <div className="stage">
              <div className="copy">
                <div className="ln" style={cssDelay(".05s")}>
                  <div className="eyebrow">
                    <i aria-hidden="true" />
                    Công nghệ lõi
                  </div>
                </div>
                <h2 className="h1" id="h-2">
                  <span className="ln">
                    <span style={cssDelay(".15s")}>DigiX</span>
                  </span>
                  <span className="ln">
                    <span style={cssDelay(".27s")}>Tự lắp ứng dụng</span>
                  </span>
                </h2>
                <div className="ln">
                  <p className="sub" style={cssDelay(".42s")}>
                    DigiX giúp doanh nghiệp tự lắp các ứng dụng quản lý vừa đủ dùng trên một nền tảng chung. Mã nguồn mở, không phải mua cả hệ thống ERP cồng kềnh.
                  </p>
                </div>
                <div className="ln">
                  <button className="cta" type="button" data-tier-go="1" style={cssDelay(".56s")}>
                    Xem cách hoạt động
                  </button>
                </div>
              </div>
              <div className="stackwrap mockwrap">
                <MockWindow active="2" />
              </div>
            </div>
          </section>
          <section className="tiers" aria-label="DigiX hoạt động ra sao">
            <div className="tiers-in">
              <div className="tiers-vis">
                <MockWindow />
              </div>
              <div className="tiers-txt">
                <article className="tier step" data-tier="1" aria-labelledby="step-1">
                  <div className="tnum" aria-hidden="true">1</div>
                  <h3 id="step-1">Lập công ty</h3>
                  <p>Tạo tài khoản quản trị, mời người, chia vai trò.</p>
                </article>
                <article className="tier step" data-tier="2" aria-labelledby="step-2">
                  <div className="tnum" aria-hidden="true">2</div>
                  <h3 id="step-2">Bật chức năng cần dùng</h3>
                  <p>Chọn trong danh mục có sẵn, không phải cài thêm.</p>
                </article>
                <article className="tier step" data-tier="3" aria-labelledby="step-3">
                  <div className="tnum" aria-hidden="true">3</div>
                  <h3 id="step-3">Chọn thành ứng dụng</h3>
                  <p>Chọn những trang cần có, xem trước ở bản nháp, ưng ý thì xuất bản.</p>
                </article>
                <article className="tier step" data-tier="4" aria-labelledby="step-4">
                  <div className="tnum" aria-hidden="true">4</div>
                  <h3 id="step-4">Làm việc và duyệt hằng ngày</h3>
                  <p>Việc cần duyệt tự tới đúng người, ai làm gì đều được ghi lại.</p>
                </article>
              </div>
            </div>
          </section>
          <section className="kit" aria-labelledby="kit-h">
            <h3 id="kit-h">Có sẵn trong DigiX</h3>
            <div className="marquee">
              <div className="track">
                <KitList />
                <KitList ariaHidden />
              </div>
            </div>
            <p className="foot">
              Dữ liệu trong hình minh họa là dữ liệu mẫu. DigiX là dự án mã nguồn mở và đang trong giai đoạn phát triển.
            </p>
          </section>
        </div>

        <div className="frame" id="lienhe" data-frame="3">
          <section className="hero contact" aria-labelledby="h-3">
            <div className="stage">
              <div className="copy">
                <div className="ln" style={cssDelay(".05s")}>
                  <div className="eyebrow">
                    <i aria-hidden="true" />
                    Công nghệ lõi
                  </div>
                </div>
                <h2 className="h1" id="h-3">
                  <span className="ln">
                    <span style={cssDelay(".15s")}>Liên hệ</span>
                  </span>
                  <span className="ln">
                    <span style={cssDelay(".27s")}>với chúng tôi</span>
                  </span>
                </h2>
                <div className="ln">
                  <p className="sub" style={cssDelay(".42s")}>
                    DigiX là phần mềm mã nguồn mở. Bạn có thể xem mã, báo lỗi, góp ý hoặc đưa công ty mình vào dùng thử.
                  </p>
                </div>
                <div className="cgrid">
                  <a className="ccard" href="https://github.com/open-digix/open-digix" target="_blank" rel="noopener">
                    <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="m8 8-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14" />
                    </svg>
                    <b>Mã nguồn</b>
                    <span>Xem toàn bộ mã của DigiX trên GitHub.</span>
                    <em>
                      Mở GitHub
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                        <path d="M7 17 17 7M9 7h8v8" />
                      </svg>
                    </em>
                  </a>
                  <a className="ccard" href="https://github.com/open-digix/open-digix/issues/new/choose" target="_blank" rel="noopener">
                    <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <rect x="7" y="7" width="10" height="13" rx="5" />
                      <path d="M12 7V4M9 4.5 10 6M15 4.5 14 6M3 12h4M17 12h4M4 7l3 2M20 7l-3 2M4 18l3-2M20 18l-3-2" />
                    </svg>
                    <b>Báo lỗi và góp ý</b>
                    <span>Gặp lỗi hay có ý tưởng? Mở một issue cho nhóm.</span>
                    <em>
                      Mở issue mới
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                        <path d="M7 17 17 7M9 7h8v8" />
                      </svg>
                    </em>
                  </a>
                  <a className="ccard" href="https://github.com/open-digix/open-digix#readme" target="_blank" rel="noopener">
                    <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <circle cx="9" cy="8" r="3.2" />
                      <path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5" />
                      <path d="M17 8v6M14 11h6" />
                    </svg>
                    <b>Đưa công ty vào dùng</b>
                    <span>Quản trị viên đăng ký không gian cho công ty, rồi mời thành viên vào.</span>
                    <em>
                      Hướng dẫn trong README
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                        <path d="M7 17 17 7M9 7h8v8" />
                      </svg>
                    </em>
                  </a>
                  <a className="ccard" href="https://github.com/open-digix/open-digix/blob/main/CONTRIBUTING.md" target="_blank" rel="noopener">
                    <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />
                    </svg>
                    <b>Đóng góp mã</b>
                    <span>Muốn cùng làm? Đọc hướng dẫn đóng góp trước khi gửi PR.</span>
                    <em>
                      Hướng dẫn đóng góp
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                        <path d="M7 17 17 7M9 7h8v8" />
                      </svg>
                    </em>
                  </a>
                </div>
              </div>
              <div className="scene" />
            </div>
          </section>
          <footer className="site-foot">
            <div className="sf-in">
              <a className="sf-brand" href="#" data-home="" aria-label="DigiX Lab, về trang đầu">
                <svg viewBox="120 104 272 304" aria-hidden="true">
                  <path d="M136 120H200L240 200V232H208L136 160Z" fill="#fff" />
                  <path d="M376 120V184L296 240H264V208L336 120Z" fill="#2DD4BF" />
                  <path d="M376 392H312L272 312V280H304L376 352Z" fill="#fff" />
                  <path d="M136 392V328L216 272H248V304L176 392Z" fill="#fff" />
                </svg>
                <div>
                  <b>DigiX Lab</b>
                  <span>Một Nền Tảng, Vạn Tiềm Năng</span>
                </div>
              </a>
              <nav className="sf-col" aria-label="Khám phá">
                <h4>Khám phá</h4>
                <a href="#hpdi" data-frame="0">H-P-D-I</a>
                <a href="#dxos" data-frame="1">DX-OS</a>
                <a href="#digix" data-frame="2">Sản phẩm</a>
                <a href="#lienhe" data-frame="3">Liên hệ</a>
              </nav>
              <nav className="sf-col" aria-label="Mã nguồn">
                <h4>Mã nguồn</h4>
                <a href="https://github.com/open-digix/open-digix" target="_blank" rel="noopener">GitHub</a>
                <a href="https://github.com/open-digix/open-digix/issues" target="_blank" rel="noopener">Báo lỗi</a>
                <a href="https://github.com/open-digix/open-digix/blob/main/CONTRIBUTING.md" target="_blank" rel="noopener">Hướng dẫn đóng góp</a>
              </nav>
              <nav className="sf-col" aria-label="Quy định">
                <h4>Quy định</h4>
                <a href="https://github.com/open-digix/open-digix/blob/main/LICENSE" target="_blank" rel="noopener">Giấy phép Apache-2.0</a>
                <a href="https://github.com/open-digix/open-digix/blob/main/SECURITY.md" target="_blank" rel="noopener">Chính sách bảo mật</a>
                <a href="https://github.com/open-digix/open-digix/blob/main/CODE_OF_CONDUCT.md" target="_blank" rel="noopener">Quy tắc ứng xử</a>
              </nav>
            </div>
            <div className="sf-bottom">
              <span>© 2026 DigiX Lab. Phần mềm mã nguồn mở theo giấy phép Apache-2.0.</span>
              <span>Đang trong giai đoạn phát triển.</span>
            </div>
          </footer>
        </div>
      </main>
      <button className="corner" id="corner" type="button" aria-label="Về đầu khung, ráp lại chữ X" />
      <button className="corner down" id="nextWing" type="button" aria-label="Sang trang tiếp theo" />
    </div>
  );
}
