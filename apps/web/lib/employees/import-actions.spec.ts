/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const { apiCall } = vi.hoisted(() => ({ apiCall: vi.fn() }));
vi.mock("@/lib/api/server", () => ({ apiCall }));

import { uploadEmployeeImportAction, confirmEmployeeImportAction } from "./import-actions";

describe("Employee import actions", () => {
  beforeEach(() => apiCall.mockReset());

  it("sends the file to the app scoped Employee import endpoint", async () => {
    const form = new FormData();
    form.append("file", new File(["employeeCode,fullName"], "staff.csv", { type: "text/csv" }));
    apiCall.mockResolvedValue({ id: "import-id" });
    expect(await uploadEmployeeImportAction("app-id", form)).toMatchObject({ ok: true, data: { id: "import-id" } });
    expect(apiCall).toHaveBeenCalledWith("/v1/apps/app-id/employees/imports", { method: "POST", form });
  });

  it("links an uploaded file to the active conversation", async () => {
    const form = new FormData();
    form.append("file", new File(["employeeCode,fullName"], "staff.csv", { type: "text/csv" }));
    apiCall.mockResolvedValue({ id: "import-id" });
    await uploadEmployeeImportAction("app-id", form, "conversation-id");
    expect(apiCall).toHaveBeenCalledWith("/v1/apps/app-id/employees/imports?conversationId=conversation-id", { method: "POST", form });
  });

  it("does not expose an English backend error on confirmation", async () => {
    apiCall.mockImplementationOnce(() => { throw new Error("Internal Server Error"); });
    const result = await confirmEmployeeImportAction("app-id", "import-id");
    expect(result).toMatchObject({ ok: false });
    if (!result.ok) expect(result.error).toMatch(/Không thể xác nhận nhập nhân viên/);
  });
});
