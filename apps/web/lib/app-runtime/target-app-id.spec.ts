/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, it, expect } from "vitest";
import { resolveRuntimeTargetAppId } from "./target-app-id";

describe("resolveRuntimeTargetAppId (F06 review fix)", () => {
  const ERP_ENV_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const CRM_ENV_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

  it("đổi slug ERP mẫu sang RUNTIME_ERP_APP_ID ở chế độ API", () => {
    for (const slug of ["erp", "erp-a", "11111111-1111-4111-8111-111111111111"]) {
      expect(
        resolveRuntimeTargetAppId({
          appId: slug,
          runtimeAppId: slug,
          isApiMode: true,
          erpAppId: ERP_ENV_ID,
          crmAppId: CRM_ENV_ID,
        }),
      ).toBe(ERP_ENV_ID);
    }
  });

  it("đổi slug CRM mẫu sang RUNTIME_CRM_APP_ID ở chế độ API", () => {
    for (const slug of ["crm", "crm-a", "22222222-2222-4222-8222-222222222222"]) {
      expect(
        resolveRuntimeTargetAppId({
          appId: slug,
          runtimeAppId: slug,
          isApiMode: true,
          erpAppId: ERP_ENV_ID,
          crmAppId: CRM_ENV_ID,
        }),
      ).toBe(CRM_ENV_ID);
    }
  });

  it("giữ nguyên UUID ứng dụng mới tạo từ Builder kể cả khi cả 2 biến môi trường đều có giá trị", () => {
    const builderAppId = "5e843f69-13b6-4905-a36c-58361a4d8c63";
    expect(
      resolveRuntimeTargetAppId({
        appId: builderAppId,
        runtimeAppId: builderAppId,
        isApiMode: true,
        erpAppId: ERP_ENV_ID,
        crmAppId: CRM_ENV_ID,
      }),
    ).toBe(builderAppId);
  });

  it("dùng runtimeAppId ở chế độ mock", () => {
    expect(
      resolveRuntimeTargetAppId({
        appId: "erp-a",
        runtimeAppId: "11111111-1111-4111-8111-111111111111",
        isApiMode: false,
        erpAppId: ERP_ENV_ID,
        crmAppId: CRM_ENV_ID,
      }),
    ).toBe("11111111-1111-4111-8111-111111111111");
  });
});
