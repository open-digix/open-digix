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

import type { Metadata } from "next";
import { Suspense } from "react";
import EnforceLightMode from "@/components/common/EnforceLightMode";
import RegisterFlow from "./RegisterFlow";
import "./register.css";

export const metadata: Metadata = {
  title: "Đăng ký · DigiX",
  description: "Tạo doanh nghiệp mới hoặc tham gia không gian làm việc số DigiX",
};

export default function RegisterPage() {
  return (
    <div data-theme="light">
      <EnforceLightMode />
      <Suspense
        fallback={
          <div
            className="register-page"
            data-theme="light"
            style={{ minHeight: "100vh", background: "var(--canvas)" }}
          />
        }
      >
        <RegisterFlow />
      </Suspense>
    </div>
  );
}
