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

// DỮ LIỆU MẪU THỬ - CHỈ DÙNG CHO PROTOTYPE GIAO DIỆN KHI CHƯA CÓ API THẬT

export interface MockApp {
  id: string;
  name: string;
  desc: string;
  version: string;
  status: "published" | "draft";
  icon: string;
  tone?: string;
}

export const SAMPLE_APPS: MockApp[] = [
  {
    id: "purchase",
    name: "Đề nghị mua sắm",
    desc: "Tiếp nhận và phê duyệt đề xuất mua sắm nội bộ",
    version: "v1.0",
    status: "published",
    icon: "ĐM",
    tone: "",
  },
  {
    id: "leave",
    name: "Đăng ký nghỉ phép",
    desc: "Quản lý đơn nghỉ phép và tuyến phê duyệt",
    version: "v1.0",
    status: "published",
    icon: "NP",
    tone: "blue",
  },
  {
    id: "onboard",
    name: "Tiếp nhận nhân sự",
    desc: "Chuẩn bị hồ sơ và phân công đầu việc",
    version: "v0.2",
    status: "draft",
    icon: "NS",
    tone: "gold",
  },
];

