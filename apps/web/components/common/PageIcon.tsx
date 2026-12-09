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

import type { PageIconName } from "../../lib/app-runtime/page-icon";

const paths: Record<PageIconName, React.ReactNode> = {
  file: (
    <>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6M8 13h8M8 17h8" />
    </>
  ),
  coins: (
    <>
      <circle cx="8" cy="8" r="5" />
      <path d="M8 5v6m-2-5h3a1.5 1.5 0 0 1 0 3H7m7-4a5 5 0 1 1-4 9m5 0v6m-2-5h3a1.5 1.5 0 0 1 0 3h-2" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8" r="3" />
      <path d="M3 20v-2a6 6 0 0 1 12 0v2H3zm14-15a3 3 0 0 1 0 6m1 3a5 5 0 0 1 3 5v1h-3" />
    </>
  ),
  "id-card": (
    <>
      <rect x="2" y="5" width="20" height="14" rx="2" />
      <circle cx="8" cy="11" r="2" />
      <path d="M5 16a3 3 0 0 1 6 0M14 10h5m-5 4h3" />
    </>
  ),
  dashboard: (
    <>
      <rect x="3" y="3" width="8" height="9" rx="1.5" />
      <rect x="13" y="3" width="8" height="5" rx="1.5" />
      <rect x="13" y="10" width="8" height="11" rx="1.5" />
      <rect x="3" y="14" width="8" height="7" rx="1.5" />
    </>
  ),
  inbox: (
    <>
      <path d="M3 13h5l1.5 3h5L16 13h5" />
      <path d="M5.5 5h13L21 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-6z" />
      <path d="M12 3v7m-3-3 3 3 3-3" />
    </>
  ),
  handshake: (
    <>
      <path d="m2 9 4-4 4 1 2 2 2-2 4-1 4 4-4 4-4 5a2 2 0 0 1-3 0l-5-5-4-4z" />
      <path d="m8 11 4-3m2 7 2 2m-5-5 4 4" />
    </>
  ),
  cart: (
    <>
      <circle cx="9" cy="20" r="1" />
      <circle cx="19" cy="20" r="1" />
      <path d="M2 3h2l2.5 12h13l2-9H5" />
    </>
  ),
  package: (
    <>
      <path d="m12 2 9 5-9 5-9-5 9-5zM3 7v10l9 5 9-5V7M12 12v10M7.5 4.5l9 5" />
    </>
  ),
  toolbox: (
    <>
      <rect x="3" y="7" width="18" height="14" rx="2" />
      <path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18m-11-2v4h4v-4" />
    </>
  ),
  trending: (
    <>
      <path d="m3 17 6-6 4 4 8-8M15 7h6v6" />
    </>
  ),
  chart: (
    <>
      <path d="M3 3v18h18M7 17v-4m5 4V7m5 10v-7" />
    </>
  ),
  check: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <path d="m7 12 3 3 7-7" />
    </>
  ),
  form: (
    <>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h5" />
      <path d="m16 17 2 2 3-4" />
    </>
  ),
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M7 3v4m10-4v4M3 10h18M8 15h3m3 0h3" />
    </>
  ),
  // Phân ca: người + mũi tên giao ca (khác hẳn icon lịch của Ca làm việc).
  assignment: (
    <>
      <circle cx="9" cy="7" r="3.5" />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
      <path d="M16 12h6m-2.5-2.5L22 12l-2.5 2.5" />
    </>
  ),
  // Chấm công (mục cha): đồng hồ bấm giờ, khác Bảng chấm công (đồng hồ).
  timer: (
    <>
      <circle cx="12" cy="14" r="8" />
      <path d="M12 10v4l2.5 1.5M10 2h4m-2 0v4m7.5 1.5 1.5-1.5" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  clipboard: (
    <>
      <rect x="4" y="4" width="16" height="18" rx="2" />
      <path d="M9 4V2h6v2m-7 7h8m-8 4h5m2 2 2 2 3-4" />
    </>
  ),
  "calendar-check": (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      {/* Dấu tích nằm trong lịch (trước đây vẽ lệch ra ngoài khung). */}
      <path d="M7 3v4m10-4v4M3 10h18M9 15.5l2 2 4-4" />
    </>
  ),
  sliders: (
    <>
      <path d="M4 21v-7m0-4V3m8 18v-9m0-4V3m8 18v-5m0-4V3M2 14h4m4-6h4m4 8h4" />
    </>
  ),
  receipt: (
    <>
      <path d="M5 3v18l3-2 2 2 2-2 2 2 2-2 3 2V3l-3 2-2-2-2 2-2-2-2 2-3-2z" />
      <path d="M9 9h6M9 13h6M9 17h4" />
    </>
  ),
  wallet: (
    <>
      <path d="M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" />
      <path d="M16 12h5v4h-5a2 2 0 0 1 0-4z" />
      <path d="M7 5V3h10v2" />
    </>
  ),
  "file-input": (
    <>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6M8 15h8M12 11v8" />
    </>
  ),
};

export default function PageIcon({ name }: { name: PageIconName }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}
