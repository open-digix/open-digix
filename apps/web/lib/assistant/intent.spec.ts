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

import { describe, it, expect } from "vitest";
import {
  classifyClientAiIntent,
  aiWriteToolLabelVi,
  aiWriteToolMissingFieldsHint,
  aiWriteToolRequiresSecondApprover,
} from "./intent";

describe("classifyClientAiIntent (Enter chung hỏi + thêm)", () => {
  it("routes create-employee text to employees.create", () => {
    expect(
      classifyClientAiIntent("Thêm nhân viên mới mã NV001 tên Nguyễn Văn A"),
    ).toEqual({ kind: "write", tool: "employees.create" });
    expect(classifyClientAiIntent("Tạo nhân viên mã NV002 tên Trần Thị B")).toEqual({
      kind: "write",
      tool: "employees.create",
    });
    expect(classifyClientAiIntent("Add employee NV003 John Doe")).toEqual({
      kind: "write",
      tool: "employees.create",
    });
    expect(
      classifyClientAiIntent("Hãy tạo đề xuất thêm 1 nhân viên mới mã NV004"),
    ).toEqual({ kind: "write", tool: "employees.create" });
    expect(
      classifyClientAiIntent("Tạo một nhân viên mã NV005 tên Lê Minh Anh"),
    ).toEqual({ kind: "write", tool: "employees.create" });
  });

  it("still routes employee contact updates to employees.update", () => {
    expect(
      classifyClientAiIntent("Sửa thông tin liên hệ của nhân viên NV-1"),
    ).toEqual({ kind: "write", tool: "employees.update" });
    expect(classifyClientAiIntent("Cập nhật email của nhân viên NV-1")).toEqual({
      kind: "write",
      tool: "employees.update",
    });
  });

  it("routes the other write tools", () => {
    expect(classifyClientAiIntent("Thêm khách hàng mới mã KH-1 tên Công ty A")).toEqual({
      kind: "write",
      tool: "customers.create",
    });
    expect(classifyClientAiIntent("Thêm vật tư mới mã VT-1 tên Bàn ghế")).toEqual({
      kind: "write",
      tool: "materials.create",
    });
    expect(classifyClientAiIntent("Tạo yêu cầu mua 2 bàn ghế")).toEqual({
      kind: "write",
      tool: "purchase_requests.create_draft",
    });
    expect(classifyClientAiIntent("Tạo kỳ lương tháng 12 năm 2026")).toEqual({
      kind: "write",
      tool: "payroll.create_period",
    });
    expect(classifyClientAiIntent("Tính lương kỳ tháng 12")).toEqual({
      kind: "write",
      tool: "payroll.compute_run",
    });
  });

  it("never routes a bare delete sentence to a proposal", () => {
    expect(classifyClientAiIntent("Xóa nhân viên NV-1")).toEqual({ kind: "unclear" });
    expect(classifyClientAiIntent("Xóa vật tư VT-1")).toEqual({ kind: "unclear" });
    expect(classifyClientAiIntent("Delete customer KH-1")).toEqual({ kind: "unclear" });
  });

  it("routes ordinary questions to read-only ask", () => {
    expect(classifyClientAiIntent("Tồn kho tính thế nào?")).toEqual({ kind: "read" });
    expect(classifyClientAiIntent("Vật tư VT-1 còn bao nhiêu?")).toEqual({ kind: "read" });
    expect(classifyClientAiIntent("")).toEqual({ kind: "unclear" });
  });

  it("labels tools in Vietnamese and flags second-approver tools", () => {
    expect(aiWriteToolLabelVi("employees.create")).toBe("Tạo nhân viên");
    expect(aiWriteToolLabelVi("employees.soft_delete")).toBe("Xóa nhân viên");
    expect(aiWriteToolRequiresSecondApprover("employees.soft_delete")).toBe(true);
    expect(aiWriteToolLabelVi("customers.create")).toBe("Tạo khách hàng");
    expect(aiWriteToolLabelVi("payroll.create_period")).toBe("Tạo kỳ lương");
    expect(aiWriteToolRequiresSecondApprover("payroll.create_period")).toBe(true);
    expect(aiWriteToolRequiresSecondApprover("attendance.create_request")).toBe(true);
    expect(aiWriteToolRequiresSecondApprover("receipts.receive")).toBe(true);
    expect(aiWriteToolRequiresSecondApprover("employees.create")).toBe(false);
    expect(aiWriteToolRequiresSecondApprover("customers.create")).toBe(false);
  });

  it("gives a tool-specific missing-fields hint", () => {
    expect(aiWriteToolMissingFieldsHint("employees.create")).toBe(
      "mã và tên nhân viên",
    );
    expect(aiWriteToolMissingFieldsHint("customers.create")).toBe(
      "mã và tên khách hàng",
    );
    expect(aiWriteToolMissingFieldsHint("unknown.tool")).toBe("thông tin còn thiếu");
  });
});
