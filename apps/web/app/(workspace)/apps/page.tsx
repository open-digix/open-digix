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

import { Suspense } from "react";
import type { Metadata } from "next";
import AppsView from "./AppsView";

export const metadata: Metadata = {
  title: "Ứng dụng · DigiX",
};

export default function AppsPage() {
  return (
    <Suspense
      fallback={
        <div className="page apps-page">
          <div className="panel empty-state">
            <p>Đang tải danh sách ứng dụng...</p>
          </div>
        </div>
      }
    >
      <AppsView />
    </Suspense>
  );
}
