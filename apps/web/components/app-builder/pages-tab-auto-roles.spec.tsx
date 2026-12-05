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

import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import PagesTab from "./PagesTab";
import { CATALOG_FIXTURE_FEATURES } from "../../lib/app-config/__fixtures__/catalog";
import { buildDefaultRoles } from "../../lib/app-config/default-layout";
import type { AppDraftPage } from "../../lib/app-config/types";

const ERP = CATALOG_FIXTURE_FEATURES.filter((f) => f.domain === "erp");

describe("PagesTab tick san vai tro (#188)", () => {
  it("them thanh phan moi thi tick san vai tro co quyen cho khoi va trang", () => {
    const onChangePages = vi.fn();
    const page: AppDraftPage = {
      id: "trang",
      label: "Trang 1",
      path: "trang-1",
      layout: "single",
      components: [],
    };
    render(
      <PagesTab
        pages={[page]}
        enabledFeatures={ERP.map((f) => ({ id: f.id, version: f.version }))}
        catalogFeatures={ERP}
        roles={buildDefaultRoles(ERP)}
        canEdit={true}
        onChangePages={onChangePages}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Thêm thành phần/ }));

    const next = onChangePages.mock.calls.at(-1)?.[0] as AppDraftPage[];
    const comp = next[0].components[0];
    // Khối mặc định: bảng vật tư (quyền xem) -> 3 vai trò ERP đều có quyền
    expect(comp.type).toBe("table");
    expect(comp.visibleToRoles).toEqual(["buyer", "approver", "warehouse"]);
    expect(next[0].visibleToRoles).toEqual(["buyer", "approver", "warehouse"]);
  });
});
