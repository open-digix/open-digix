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

import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";

const mockAskAction = vi.fn();
const mockCreateConversationAction = vi.fn();
const mockGetConversationAction = vi.fn();
const mockListConversationsAction = vi.fn();
const mockGetAiSourceDetailAction = vi.fn();
const mockListAiSourcesAction = vi.fn();
const mockGetAiPolicyAction = vi.fn();
const mockProposeAiAction = vi.fn();
const mockGetAiAction = vi.fn();
const mockConfirmAiAction = vi.fn();
const mockCancelAiAction = vi.fn();
const mockUploadEmployeeImportAction = vi.fn();
const mockGetEmployeeImportAction = vi.fn();

vi.mock("../../lib/employees/import-actions", () => ({
  uploadEmployeeImportAction: (...args: unknown[]) => mockUploadEmployeeImportAction(...args),
  getEmployeeImportAction: (...args: unknown[]) => mockGetEmployeeImportAction(...args),
  confirmEmployeeImportAction: vi.fn(),
}));

vi.mock("../../lib/assistant/actions", () => ({
  askAction: (...args: unknown[]) => mockAskAction(...args),
  createConversationAction: (...args: unknown[]) => mockCreateConversationAction(...args),
  getConversationAction: (...args: unknown[]) => mockGetConversationAction(...args),
  listConversationsAction: (...args: unknown[]) => mockListConversationsAction(...args),
  getAiPolicyAction: (...args: unknown[]) => mockGetAiPolicyAction(...args),
  proposeAiAction: (...args: unknown[]) => mockProposeAiAction(...args),
  getAiAction: (...args: unknown[]) => mockGetAiAction(...args),
  confirmAiAction: (...args: unknown[]) => mockConfirmAiAction(...args),
  cancelAiAction: (...args: unknown[]) => mockCancelAiAction(...args),
}));

vi.mock("../../lib/ai-sources/actions", () => ({
  getAiSourceDetailAction: (...args: unknown[]) => mockGetAiSourceDetailAction(...args),
  listAiSourcesAction: (...args: unknown[]) => mockListAiSourcesAction(...args),
}));

vi.mock("next/link", () => ({
  default: ({
    children,
    href,
    ...props
  }: {
    children: React.ReactNode;
    href: string;
    [key: string]: unknown;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

import AssistantView from "./AssistantView";
import TableComponent from "../app-runtime/components/TableComponent";
import type { DataSource, NormalizedComponent } from "@/lib/app-runtime/types";
import * as assistantClient from "../../lib/assistant/client";

const ERP_ID = "11111111-1111-4111-8111-111111111111";
const CRM_ID = "22222222-2222-4222-8222-222222222222";
const PROPOSAL_ID = "60000000-0000-4000-8000-000000000006";
const PROPOSAL_CHECKSUM = "a".repeat(64);

function employeeProposal(overrides: Record<string, unknown> = {}) {
  return {
    id: PROPOSAL_ID,
    tool: "employees.create",
    domain: "employees",
    operation: "create",
    targetId: null,
    payload: { employeeCode: "NV001", fullName: "Nguyễn Văn A" },
    batchItems: null,
    beforeSnapshot: null,
    expectedVersion: null,
    proposalChecksum: PROPOSAL_CHECKSUM,
    idempotencyKey: "key-1",
    status: "proposed",
    expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
    preview: {
      before: null,
      after: { employeeCode: "NV001", fullName: "Nguyễn Văn A" },
      diff: [
        { field: "employeeCode", before: null, after: "NV001" },
        { field: "fullName", before: null, after: "Nguyễn Văn A" },
      ],
    },
    ...overrides,
  };
}

async function openEmployeePreview() {
  mockProposeAiAction.mockResolvedValueOnce({
    ok: true,
    data: employeeProposal(),
  });

  render(
    <AssistantView
      initialApps={[{ id: ERP_ID, name: "ERP Vật tư", version: 1 }]}
    />,
  );

  const textarea = screen.getByTestId("assistant-query-input");
  fireEvent.change(textarea, {
    target: { value: "Thêm nhân viên mới mã NV001 tên Nguyễn Văn A" },
  });
  fireEvent.keyDown(textarea, { key: "Enter", shiftKey: false });

  await waitFor(() => {
    expect(screen.getByTestId("assistant-action-preview")).toBeTruthy();
  });
}

/**
 * Trường hợp trong ảnh chụp của Pham: employees.create cho NV-TEST-01 /
 * Nguyễn Văn An, đủ 8 trường như server trả về (kể cả effectiveFrom
 * dạng ISO do server ép ngày tạo, và effectiveTo null).
 */
const SCREENSHOT_EFFECTIVE_FROM = "2026-12-07T10:00:00.000Z";

function fullEmployeeProposal(overrides: Record<string, unknown> = {}) {
  const payload = {
    employeeCode: "NV-TEST-01",
    fullName: "Nguyễn Văn An",
    workEmail: "an.nguyen@congty.vn",
    workPhone: "0901234567",
    departmentRef: "Kinh doanh",
    positionRef: "Nhân viên kinh doanh",
    effectiveFrom: SCREENSHOT_EFFECTIVE_FROM,
    effectiveTo: null,
  };
  const diff = [
    { field: "fullName", before: null, after: "Nguyễn Văn An" },
    { field: "workEmail", before: null, after: "an.nguyen@congty.vn" },
    { field: "workPhone", before: null, after: "0901234567" },
    { field: "effectiveTo", before: null, after: null },
    { field: "positionRef", before: null, after: "Nhân viên kinh doanh" },
    { field: "employeeCode", before: null, after: "NV-TEST-01" },
    { field: "departmentRef", before: null, after: "Kinh doanh" },
    { field: "effectiveFrom", before: null, after: SCREENSHOT_EFFECTIVE_FROM },
  ];
  return {
    id: PROPOSAL_ID,
    tool: "employees.create",
    domain: "employees",
    operation: "create",
    targetId: null,
    payload,
    batchItems: null,
    beforeSnapshot: null,
    expectedVersion: null,
    proposalChecksum: PROPOSAL_CHECKSUM,
    idempotencyKey: "key-1",
    status: "proposed",
    expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
    preview: {
      before: null,
      after: { ...payload },
      diff,
    },
    ...overrides,
  };
}

async function openFullEmployeePreview() {
  mockProposeAiAction.mockResolvedValueOnce({
    ok: true,
    data: fullEmployeeProposal(),
  });

  render(
    <AssistantView
      initialApps={[{ id: ERP_ID, name: "ERP Vật tư", version: 1 }]}
    />,
  );

  const textarea = screen.getByTestId("assistant-query-input");
  fireEvent.change(textarea, {
    target: { value: "Thêm nhân viên mới mã NV-TEST-01 tên Nguyễn Văn An" },
  });
  fireEvent.keyDown(textarea, { key: "Enter", shiftKey: false });

  await waitFor(() => {
    expect(screen.getByTestId("assistant-action-preview")).toBeTruthy();
  });
}

/**
 * employees.update: payload server lưu là toàn bộ body đã gộp từ bản
 * ghi hiện tại (xem maybeMergeEmployeePlan) — plan gốc của model chỉ
 * có workEmail/workPhone. Diff vì vậy liệt kê cả các trường không đổi.
 */
const EMPLOYEE_UPDATE_TARGET_ID = "50000000-0000-4000-8000-000000000005";

function employeeUpdateProposal(overrides: Record<string, unknown> = {}) {
  const mergedPayload = {
    employeeCode: "NV001",
    fullName: "Nguyễn Văn A",
    workEmail: "a@congty.vn",
    workPhone: "0901234567",
    departmentRef: null,
    positionRef: null,
    approverMembershipId: null,
    employmentStatus: "active",
    effectiveFrom: "2026-12-07",
    effectiveTo: null,
  };
  const before = {
    employeeCode: "NV001",
    fullName: "Nguyễn Văn A",
    workEmail: "a@congty.vn",
    workPhone: "0901111111",
    departmentRef: null,
    positionRef: null,
    employmentStatus: "active",
    effectiveFrom: "2026-12-07",
    effectiveTo: null,
  };
  return {
    id: PROPOSAL_ID,
    tool: "employees.update",
    domain: "employees",
    operation: "update",
    targetId: EMPLOYEE_UPDATE_TARGET_ID,
    payload: mergedPayload,
    batchItems: null,
    beforeSnapshot: before,
    expectedVersion: 3,
    proposalChecksum: PROPOSAL_CHECKSUM,
    idempotencyKey: "key-1",
    status: "proposed",
    expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
    preview: {
      before,
      after: { ...before, workPhone: "0901234567" },
      diff: [
        { field: "employeeCode", before: "NV001", after: "NV001" },
        { field: "fullName", before: "Nguyễn Văn A", after: "Nguyễn Văn A" },
        { field: "workEmail", before: "a@congty.vn", after: "a@congty.vn" },
        { field: "workPhone", before: "0901111111", after: "0901234567" },
        { field: "departmentRef", before: null, after: null },
        { field: "positionRef", before: null, after: null },
        { field: "employmentStatus", before: "active", after: "active" },
        { field: "effectiveFrom", before: "2026-12-07", after: "2026-12-07" },
        { field: "effectiveTo", before: null, after: null },
      ],
    },
    ...overrides,
  };
}

/** Đề xuất gộp (batch) materials.create: mục đầu + 2 mục còn lại. */
function materialBatchProposal(overrides: Record<string, unknown> = {}) {
  const batchItems = [
    {
      tool: "materials.create",
      domain: "materials",
      operation: "create",
      targetId: null,
      payload: { sku: "VT002", name: "Bu lông", unit: "cái" },
      expectedVersion: null,
    },
    {
      tool: "materials.create",
      domain: "materials",
      operation: "create",
      targetId: null,
      payload: { sku: "VT003", name: "Đinh vít", unit: "cái" },
      expectedVersion: null,
    },
  ];
  return {
    id: PROPOSAL_ID,
    tool: "materials.create",
    domain: "materials",
    operation: "create",
    targetId: null,
    payload: { sku: "VT001", name: "Ốc vít", unit: "cái" },
    batchItems,
    beforeSnapshot: null,
    expectedVersion: null,
    proposalChecksum: PROPOSAL_CHECKSUM,
    idempotencyKey: "key-1",
    status: "proposed",
    expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
    preview: {
      before: null,
      after: { sku: "VT001", name: "Ốc vít", unit: "cái" },
      diff: [
        { field: "sku", before: null, after: "VT001" },
        { field: "name", before: null, after: "Ốc vít" },
        { field: "unit", before: null, after: "cái" },
      ],
    },
    ...overrides,
  };
}

describe("AssistantView Component (F09 B13b)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetAiAction.mockResolvedValue({ ok: true, data: { status: "pending_approval" } });
    window.localStorage.clear();
    mockListConversationsAction.mockResolvedValue({ ok: true, data: [] });
    mockGetAiPolicyAction.mockResolvedValue({ ok: true, data: null });
    mockCreateConversationAction.mockResolvedValue({
      ok: true,
      data: {
        id: "conversation-test",
        appId: ERP_ID,
        title: "",
        updatedAt: "2026-12-05T00:00:00.000Z",
      },
    });
    mockGetConversationAction.mockResolvedValue({
      ok: true,
      data: {
        id: "conversation-test",
        appId: ERP_ID,
        title: "",
        updatedAt: "2026-12-05T00:00:00.000Z",
        messages: [],
      },
    });
    mockListAiSourcesAction.mockResolvedValue({ ok: true, data: [] });
    mockGetAiSourceDetailAction.mockResolvedValue({
      ok: true,
      data: {
        sourceId: "src-99",
        applicationVersionId: "version-4",
        kind: "file",
        version: 4,
        status: "active",
        authRevision: 1,
        selectedByMembershipId: "membership-1",
        createdAt: "2026-12-05T00:00:00.000Z",
        updatedAt: "2026-12-05T00:00:00.000Z",
        readerRoles: [],
        latestJob: {
          status: "succeeded",
          generation: 1,
          attempts: 1,
          errorCode: null,
        },
        storedFileId: "file-1",
        contentHash: "hash-1",
        chunkCount: 1,
        chunks: [
          {
            id: "c-1",
            ordinal: 1,
            contentHash: "chunk-hash-1",
            preview: "Nội dung quy trình phê duyệt vật tư.",
          },
        ],
      },
    });
  });

  it("sends an attached file and replies with a preview button", async () => {
    const importResult = {
      ok: true,
      data: {
        id: "import-1",
        status: "preview",
        mapping: { employeeCode: "employeeCode", fullName: "fullName" },
        rows: [{ rowNumber: 2, raw: { employeeCode: "NV-1", fullName: "An" }, normalized: { employeeCode: "NV-1", fullName: "An", workEmail: null, departmentRef: null, positionRef: null }, status: "valid", issues: [] }],
        summary: { valid: 1, duplicate: 0, error: 0 },
        result: null,
      },
    };
    mockUploadEmployeeImportAction.mockResolvedValueOnce(importResult);
    mockGetEmployeeImportAction.mockResolvedValueOnce(importResult);
    render(<AssistantView initialApps={[{ id: ERP_ID, name: "HR", version: 1 }]} />);

    const addButton = screen.getByRole("button", { name: /Th\u00eam t\u1ec7p nh\u00e2n vi\u00ean/ });
    expect(addButton.closest(".assistant-input-box")).toBeTruthy();
    const file = new File(["employeeCode,fullName\nNV-1,An"], "nhan-vien.csv", { type: "text/csv" });
    fireEvent.change(screen.getByLabelText(/Ch\u1ecdn t\u1ec7p nh\u00e2n vi\u00ean/), { target: { files: [file] } });
    expect(screen.getByTestId("assistant-import-attachment").textContent).toContain("nhan-vien.csv");
    expect(screen.getByTestId("assistant-import-attachment").closest(".assistant-input-box")).toBeTruthy();
    expect(mockUploadEmployeeImportAction).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /G\u1eedi t\u1ec7p nh\u00e2n vi\u00ean/ }));
    await waitFor(() => expect(screen.getByTestId("assistant-import-response")).toBeTruthy());
    expect(mockUploadEmployeeImportAction).toHaveBeenCalledOnce();
    expect(mockUploadEmployeeImportAction).toHaveBeenCalledWith(ERP_ID, expect.any(FormData), "conversation-test");
    expect(screen.queryByTestId("assistant-import-attachment")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(within(screen.getByTestId("assistant-import-response")).getByRole("button", { name: /Xem tr\u01b0\u1edbc/ }));
    await waitFor(() => expect(screen.getByRole("dialog", { name: /\u0110\u1ed1i so\u00e1t d\u1eef li\u1ec7u nh\u1eadp/ })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: /\u0110\u00f3ng b\u1ea3n \u0111\u1ed1i so\u00e1t/ }));
  });

  it("keeps the file for retry and prevents duplicate upload", async () => {
    let finishUpload: (result: { ok: false; error: string }) => void = () => undefined;
    mockUploadEmployeeImportAction.mockImplementationOnce(() => new Promise((resolve) => { finishUpload = resolve; }));
    render(<AssistantView initialApps={[{ id: ERP_ID, name: "HR", version: 1 }]} />);
    fireEvent.change(screen.getByLabelText(/Ch\u1ecdn t\u1ec7p nh\u00e2n vi\u00ean/), {
      target: { files: [new File(["bad"], "staff.csv", { type: "text/csv" })] },
    });
    const send = screen.getByRole("button", { name: /G\u1eedi t\u1ec7p nh\u00e2n vi\u00ean/ });
    fireEvent.click(send);
    fireEvent.click(send);
    await waitFor(() => expect(mockUploadEmployeeImportAction).toHaveBeenCalledTimes(1));
    finishUpload({ ok: false, error: "Tệp không hợp lệ." });
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Tệp không hợp lệ."));
    expect(screen.getByTestId("assistant-import-attachment")).toBeTruthy();
  });

  it("shows the preview button again when opening a saved conversation", async () => {
    mockListConversationsAction.mockResolvedValueOnce({ ok: true, data: [{
      id: "conversation-import", appId: ERP_ID, title: "staff.csv",
      createdAt: "2026-12-08T00:00:00.000Z", updatedAt: "2026-12-08T00:00:00.000Z",
    }] });
    mockGetConversationAction.mockResolvedValueOnce({ ok: true, data: {
      id: "conversation-import", appId: ERP_ID, title: "staff.csv",
      createdAt: "2026-12-08T00:00:00.000Z", updatedAt: "2026-12-08T00:00:00.000Z",
      messages: [{ id: "message-import", role: "assistant", status: "answered", content: "Preview", createdAt: "2026-12-08T00:00:00.000Z", response: {
        status: "employee_import", importId: "import-1", fileName: "staff.csv", summary: { valid: 1, duplicate: 0, error: 0 },
      } }],
    } });
    render(<AssistantView initialApps={[{ id: ERP_ID, name: "HR", version: 1 }]} />);
    fireEvent.click(await screen.findByText("staff.csv"));
    expect(await screen.findByTestId("assistant-import-response")).toBeTruthy();
    expect(within(screen.getByTestId("assistant-import-response")).getByRole("button", { name: /Xem tr\u01b0\u1edbc/ })).toBeTruthy();
  });

  it("render answered bằng segments + [n] không thực thi HTML, bấm [n] mở thẻ nguồn đúng thông tin", async () => {
    mockAskAction.mockResolvedValueOnce({
      ok: true,
      response: {
        status: "answered",
        answer: "<b>Không render HTML</b>\nQuyền: erp.purchase_requests.requests.approve",
        segments: [
          {
            text: "<b>Không render HTML</b>\nQuyền: erp.purchase_requests.requests.approve",
            citationIndexes: [1],
          },
        ],
        citations: [
          {
            sourceType: "own",
            sourceKind: "file",
            sourceId: "src-99",
            sourceVersion: 4,
            chunkRef: "c-1",
            appId: ERP_ID,
            title: "Quy trình phê duyệt vật tư",
          },
        ],
      },
    });

    const { container } = render(
      <AssistantView
        initialApps={[{ id: ERP_ID, name: "ERP Vật tư", version: 1 }]}
      />,
    );

    expect(screen.getByTestId("assistant-sources-sidebar")).toBeTruthy();

    const textarea = screen.getByTestId("assistant-query-input");
    fireEvent.change(textarea, { target: { value: "Hỏi quy trình" } });
    fireEvent.keyDown(textarea, { key: "Enter", shiftKey: false });

    await waitFor(() => {
      expect(screen.getByTestId("assistant-answered-card")).toBeTruthy();
    });

    expect(screen.queryByText("Nhập kho khi nào?")).toBeNull();

    // Chữ thường, không parse thẻ <b> thành HTML
    expect(container.querySelector('[data-testid="assistant-answer-segments"] b')).toBeNull();
    expect(screen.getByTestId("assistant-answer-segments").textContent).toContain(
      "<b>Không render HTML</b>",
    );
    expect(screen.getByTestId("assistant-answer-segments").textContent).toContain(
      "phê duyệt yêu cầu mua hàng",
    );
    expect(screen.getByTestId("assistant-answer-segments").textContent).not.toContain(
      "erp.purchase_requests.requests.approve",
    );

    // Không lưu câu hỏi vào localStorage
    expect(window.localStorage.length).toBe(0);

    // Bấm [1] mở thẻ nguồn có title, phiên bản 4, loại Tệp
    fireEvent.click(screen.getByTestId("cite-btn-1"));
    const detail = screen.getByTestId("citation-detail-card");
    await waitFor(() => {
      expect(screen.getByTestId("citation-chunk-detail").textContent).toContain(
        "Nội dung quy trình phê duyệt vật tư.",
      );
    });
    expect(mockGetAiSourceDetailAction).toHaveBeenCalledWith(ERP_ID, "src-99");
    expect(detail.textContent).toContain("Quy trình phê duyệt vật tư");
    expect(detail.textContent).toContain("phiên bản 4");
    expect(detail.textContent).toContain("Tệp");
    expect(detail.textContent).toContain("Đã lập chỉ mục");
  });

  it("hiển thị đúng trạng thái unavailable/disabled (khóa ô nhập, không nút Thử lại)", async () => {
    mockAskAction.mockResolvedValueOnce({
      ok: true,
      response: {
        status: "unavailable",
        reason: "disabled",
        retryable: false,
        citations: [],
      },
    });

    render(
      <AssistantView
        initialApps={[{ id: ERP_ID, name: "ERP Vật tư", version: 1 }]}
      />,
    );

    const textarea = screen.getByTestId("assistant-query-input");
    fireEvent.change(textarea, { target: { value: "Hỏi thử" } });
    fireEvent.click(screen.getByTestId("assistant-send-btn"));

    await waitFor(() => {
      expect(screen.getByTestId("assistant-disabled-card")).toBeTruthy();
    });
    expect(screen.getByTestId("assistant-disabled-card").textContent).toContain(
      "Digi chưa bật cho ứng dụng này",
    );
    expect(screen.queryByTestId("btn-retry-ask")).toBeNull();
    expect(screen.getByTestId("assistant-input-locked")).toBeTruthy();
  });

  it("hiển thị temporarily_unavailable kèm nút Thử lại gửi đúng câu hỏi cũ, và no_evidence không có Thử lại", async () => {
    mockAskAction
      .mockResolvedValueOnce({
        ok: true,
        response: {
          status: "unavailable",
          reason: "temporarily_unavailable",
          retryable: true,
          citations: [],
        },
      })
      .mockResolvedValueOnce({
        ok: true,
        response: {
          status: "no_evidence",
          citations: [],
        },
      });

    render(
      <AssistantView
        initialApps={[{ id: ERP_ID, name: "ERP Vật tư", version: 1 }]}
      />,
    );

    const textarea = screen.getByTestId("assistant-query-input");
    fireEvent.change(textarea, { target: { value: "Câu hỏi cần thử lại" } });
    fireEvent.click(screen.getByTestId("assistant-send-btn"));

    await waitFor(() => {
      expect(screen.getByTestId("assistant-temp-unavailable-card")).toBeTruthy();
    });
    expect(
      screen.getByTestId("assistant-temp-unavailable-card").textContent,
    ).toContain("Tạm thời không trả lời được");

    fireEvent.click(screen.getByTestId("btn-retry-ask"));
    await waitFor(() => {
      expect(mockAskAction).toHaveBeenNthCalledWith(
        2,
        ERP_ID,
        "Câu hỏi cần thử lại",
        "conversation-test",
      );
      expect(screen.getByTestId("assistant-no-evidence-card")).toBeTruthy();
    });
    expect(
      screen.getByTestId("assistant-no-evidence-card").textContent,
    ).toContain("Chưa tìm thấy thông tin phù hợp");
  });

  it("chặn câu hỏi rỗng / quá 4000 ký tự ở client, giữ Shift+Enter và xóa hội thoại khi đổi app", async () => {
    const clearSpy = vi.spyOn(assistantClient, "clearAssistantSessionForApp");
    render(
      <AssistantView
        initialApps={[
          { id: ERP_ID, name: "Vật tư và mua hàng", version: 1 },
          { id: CRM_ID, name: "Khách hàng", version: 1 },
        ]}
      />,
    );

    const textarea = screen.getByTestId("assistant-query-input");

    // Shift+Enter không gửi
    fireEvent.change(textarea, { target: { value: "Dòng 1" } });
    fireEvent.keyDown(textarea, { key: "Enter", shiftKey: true });
    expect(mockAskAction).not.toHaveBeenCalled();

    // Quá 4000 ký tự -> báo lỗi tại ô nhập, không gọi askAction
    fireEvent.change(textarea, { target: { value: "x".repeat(4001) } });
    fireEvent.click(screen.getByTestId("assistant-send-btn"));
    expect(screen.getByTestId("assistant-input-error").textContent).toContain("4000");
    expect(mockAskAction).not.toHaveBeenCalled();

    // Đổi app khi chưa có hội thoại: đổi ngay và gọi clearAssistantSessionForApp
    fireEvent.change(screen.getByTestId("assistant-app-select"), {
      target: { value: CRM_ID },
    });
    expect(clearSpy).toHaveBeenCalledWith(ERP_ID);
  });

  it("hiển thị nguồn, trạng thái index và chi tiết chunk", async () => {
    mockListAiSourcesAction.mockResolvedValueOnce({
      ok: true,
      data: [
        {
          sourceId: "src-99",
          applicationVersionId: "version-4",
          kind: "file",
          version: 4,
          status: "active",
          authRevision: 1,
          selectedByMembershipId: "membership-1",
          createdAt: "2026-12-05T00:00:00.000Z",
          updatedAt: "2026-12-05T00:00:00.000Z",
          readerRoles: [{ id: "role-1", code: "approver", name: "approver" }],
          latestJob: {
            status: "succeeded",
            generation: 1,
            attempts: 1,
            errorCode: null,
          },
        },
      ],
    });

    render(<AssistantView initialApps={[{ id: ERP_ID, name: "ERP Vật tư", version: 1 }]} />);

    expect(await screen.findByTestId("assistant-source-src-99")).toBeTruthy();
    expect(screen.getByTestId("assistant-source-src-99").textContent).toContain(
      "người duyệt",
    );
    fireEvent.click(screen.getByTestId("assistant-source-src-99"));

    const detail = await screen.findByTestId("assistant-source-detail-src-99");
    expect(detail.textContent).toContain("1 đoạn nội dung");
    expect(detail.textContent).toContain("Nội dung quy trình phê duyệt vật tư.");
    expect(mockGetAiSourceDetailAction).toHaveBeenCalledWith(ERP_ID, "src-99");
  });

  it("tải lịch sử hội thoại từ API", async () => {
    mockListConversationsAction.mockResolvedValueOnce({
      ok: true,
      data: [
        {
          id: "conversation-1",
          appId: ERP_ID,
          membershipId: "membership-1",
          title: "Quy trình mua",
          createdAt: "2026-12-05T00:00:00.000Z",
          updatedAt: "2026-12-05T00:00:00.000Z",
        },
      ],
    });

    render(<AssistantView initialApps={[{ id: ERP_ID, name: "ERP Vật tư", version: 1 }]} />);

    expect(await screen.findByText("Quy trình mua")).toBeTruthy();
  });

  it("hides inaccessible sources and shows a clear permission state", async () => {
    mockListAiSourcesAction.mockResolvedValueOnce({
      ok: false,
      status: 403,
      error: "forbidden",
    });

    render(<AssistantView initialApps={[{ id: ERP_ID, name: "ERP Vật tư", version: 1 }]} />);

    const emptyState = await screen.findByTestId("assistant-sources-empty");
    expect(emptyState.textContent).toContain("Bạn không có quyền xem nguồn");
    expect(screen.queryByTestId("assistant-source-src-99")).toBeNull();
  });

  it("mở lại cuộc trò chuyện bằng đúng appId", async () => {
    mockListConversationsAction.mockResolvedValueOnce({
      ok: true,
      data: [
        {
          id: "conversation-1",
          appId: ERP_ID,
          membershipId: "membership-1",
          title: "Quy trình mua",
          createdAt: "2026-12-05T00:00:00.000Z",
          updatedAt: "2026-12-05T00:00:00.000Z",
        },
      ],
    });
    mockGetConversationAction.mockResolvedValueOnce({
      ok: true,
      data: {
        id: "conversation-1",
        appId: ERP_ID,
        membershipId: "membership-1",
        title: "Quy trình mua",
        createdAt: "2026-12-05T00:00:00.000Z",
        updatedAt: "2026-12-05T00:00:00.000Z",
        messages: [],
      },
    });

    render(<AssistantView initialApps={[{ id: ERP_ID, name: "ERP Vật tư", version: 1 }]} />);

    fireEvent.click(await screen.findByText("Quy trình mua"));

    await waitFor(() => {
      expect(mockGetConversationAction).toHaveBeenCalledWith(ERP_ID, "conversation-1");
    });
  });

  it("Enter mở xem trước tạo nhân viên, không gọi ask và không thực thi", async () => {
    mockProposeAiAction.mockResolvedValueOnce({
      ok: true,
      data: {
        id: "60000000-0000-4000-8000-000000000006",
        tool: "employees.create",
        domain: "employees",
        operation: "create",
        targetId: null,
        payload: { employeeCode: "NV001", fullName: "Nguyễn Văn A" },
        batchItems: null,
        beforeSnapshot: null,
        expectedVersion: null,
        proposalChecksum: "a".repeat(64),
        idempotencyKey: "key-1",
        status: "proposed",
        expiresAt: "2026-12-07T06:00:00.000Z",
        preview: {
          before: null,
          after: { employeeCode: "NV001", fullName: "Nguyễn Văn A" },
          diff: [
            { field: "employeeCode", before: null, after: "NV001" },
            { field: "fullName", before: null, after: "Nguyễn Văn A" },
          ],
        },
      },
    });

    render(
      <AssistantView
        initialApps={[{ id: ERP_ID, name: "ERP Vật tư", version: 1 }]}
      />,
    );

    const textarea = screen.getByTestId("assistant-query-input");
    fireEvent.change(textarea, {
      target: { value: "Thêm nhân viên mới mã NV001 tên Nguyễn Văn A" },
    });
    fireEvent.keyDown(textarea, { key: "Enter", shiftKey: false });

    await waitFor(() => {
      expect(screen.getByTestId("assistant-action-preview")).toBeTruthy();
    });
    expect(mockProposeAiAction).toHaveBeenCalledWith(ERP_ID, {
      question: "Thêm nhân viên mới mã NV001 tên Nguyễn Văn A",
      conversationId: "conversation-test",
    });
    expect(mockAskAction).not.toHaveBeenCalled();
    expect(mockConfirmAiAction).not.toHaveBeenCalled();
    const preview = screen.getByTestId("assistant-action-preview");
    expect(preview.closest(".assistant-center-messages")).not.toBeNull();
    expect(preview.closest(".assistant-center-input-wrap")).toBeNull();
    expect(preview.textContent).toContain("tạo nhân viên");
    expect(preview.textContent).toContain("NV001");
    expect(preview.textContent).toContain("Nguyễn Văn A");
    expect(preview.querySelector("details")?.open).toBe(false);
    expect(screen.getByText("Xác nhận tạo")).toBeTruthy();
  });

  // Chat-persistent proposal tests live here (not at the end of this
  // describe block) so tests appended at the end by main merge cleanly.
  it("đề xuất hiển thị dưới dạng tin nhắn chat sau câu của người dùng, trường sửa được", async () => {
    await openEmployeePreview();

    const proposalMessage = screen.getByTestId(
      "assistant-action-proposal-message",
    );
    expect(proposalMessage.closest(".assistant-messages-inner")).not.toBeNull();
    expect(
      screen
        .getByTestId("assistant-query-input")
        .closest(".assistant-center-input-wrap")
        ?.querySelector('[data-testid="assistant-action-preview"]'),
    ).toBeNull();
    // Câu của người dùng cũng nằm trong chat, trước thẻ xem trước.
    const messages = screen.getByTestId("assistant-action-proposal-message")
      .parentElement?.children;
    expect(screen.getByText("Thêm nhân viên mới mã NV001 tên Nguyễn Văn A")).toBeTruthy();
    expect(messages).toBeTruthy();
    expect(
      screen.getByTestId("assistant-action-preview-field-employeeCode"),
    ).toBeTruthy();
    expect(
      (
        screen.getByTestId(
          "assistant-action-preview-field-employeeCode",
        ) as HTMLInputElement
      ).value,
    ).toBe("NV001");
  });

  it("xác nhận thành công ẩn nút trên thẻ và thêm tin nhắn kết quả vào chat", async () => {
    mockConfirmAiAction.mockResolvedValueOnce({
      ok: true,
      data: { status: "executed" },
    });
    await openEmployeePreview();

    fireEvent.click(screen.getByText("Xác nhận tạo"));

    await waitFor(() => {
      expect(mockConfirmAiAction).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(screen.queryByText("Xác nhận tạo")).toBeNull();
    });
    expect(screen.queryByText("Huỷ")).toBeNull();
    const card = screen.getByTestId("assistant-action-preview");
    expect(card.textContent).toContain("đã xong");
    const resultCards = screen.getAllByTestId("assistant-answered-card");
    expect(
      resultCards.some((c) => c.textContent?.includes("Tạo nhân viên đã xong.")),
    ).toBe(true);
  });

  it("tạo nhân viên qua AI chỉ tải lại bảng nhân viên cùng ứng dụng, không tải lại trang", async () => {
    const list = vi.fn()
      .mockResolvedValueOnce({ items: [{ id: "old", employeeCode: "NV-OLD", fullName: "Cũ" }] })
      .mockResolvedValueOnce({ items: [{ id: "new", employeeCode: "NV001", fullName: "Nguyễn Văn A" }] });
    const dataSource = { list } as unknown as DataSource;
    const component: NormalizedComponent = {
      id: "employee-list", type: "table", componentVersion: 1,
      featureId: "hr.employees", resource: "employees", zone: "main", order: 0, hidden: false,
    };
    const otherList = vi.fn().mockResolvedValue({ items: [{ id: "item-1", name: "Vật tư" }] });
    const otherComponent: NormalizedComponent = {
      ...component, id: "materials-list", featureId: "inventory.materials", resource: "materials",
    };
    mockProposeAiAction.mockResolvedValueOnce({ ok: true, data: employeeProposal() });
    mockConfirmAiAction.mockResolvedValueOnce({ ok: true, data: { status: "executed" } });
    render(<>
      <div data-testid="other-ui"><input aria-label="Không liên quan" defaultValue="giữ nguyên" /></div>
      <TableComponent component={component} dataSource={dataSource} appId={ERP_ID} pageId="nhan-su" />
      <TableComponent component={otherComponent} dataSource={{ list: otherList } as unknown as DataSource} appId={ERP_ID} />
      <AssistantView initialApps={[{ id: ERP_ID, name: "ERP Vật tư", version: 1 }]} />
    </>);
    expect((await screen.findAllByText("NV-OLD")).length).toBeGreaterThan(0);
    expect((await screen.findAllByText("Vật tư")).length).toBeGreaterThan(0);
    const otherUi = screen.getByTestId("other-ui");
    const textarea = screen.getByTestId("assistant-query-input");
    fireEvent.change(textarea, { target: { value: "Thêm nhân viên mới mã NV001 tên Nguyễn Văn A" } });
    fireEvent.keyDown(textarea, { key: "Enter", shiftKey: false });
    fireEvent.click(await screen.findByText("Xác nhận tạo"));
    await waitFor(() => expect(mockConfirmAiAction).toHaveBeenCalled());
    await waitFor(() => expect(within(screen.getByTestId("table-employee-list")).getAllByText("NV001").length).toBeGreaterThan(0));
    expect(list).toHaveBeenCalledTimes(2);
    expect(otherList).toHaveBeenCalledTimes(1);
    expect(otherUi).toBe(screen.getByTestId("other-ui"));
  });

  it("sửa nhân viên qua AI cập nhật riêng bảng sau khi thực thi, không cập nhật trước xác nhận", async () => {
    const list = vi.fn()
      .mockResolvedValueOnce({ items: [{ id: "employee-1", employeeCode: "NV001", fullName: "Nguyễn Văn A", workPhone: "0901111111" }] })
      .mockResolvedValueOnce({ items: [{ id: "employee-1", employeeCode: "NV001", fullName: "Nguyễn Văn A", workPhone: "0901234567" }] });
    const component: NormalizedComponent = {
      id: "employee-update-list", type: "table", componentVersion: 1,
      featureId: "hr.employees", resource: "employees", zone: "main", order: 0, hidden: false,
    };
    mockProposeAiAction.mockResolvedValueOnce({ ok: true, data: employeeUpdateProposal() });
    mockConfirmAiAction.mockResolvedValueOnce({ ok: true, data: { status: "executed" } });
    render(<>
      <TableComponent component={component} dataSource={{ list } as unknown as DataSource} appId={ERP_ID} />
      <AssistantView initialApps={[{ id: ERP_ID, name: "ERP Vật tư", version: 1 }]} />
    </>);
    const table = screen.getByTestId("table-employee-update-list");
    expect((await within(table).findAllByText("0901111111")).length).toBeGreaterThan(0);
    const textarea = screen.getByTestId("assistant-query-input");
    fireEvent.change(textarea, { target: { value: "Sửa nhân viên NV001 số điện thoại thành 0901234567" } });
    fireEvent.keyDown(textarea, { key: "Enter", shiftKey: false });
    expect(await screen.findByText("Xác nhận sửa")).toBeTruthy();
    expect(list).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText("Xác nhận sửa"));
    await waitFor(() => expect(within(table).getAllByText("0901234567").length).toBeGreaterThan(0));
    expect(list).toHaveBeenCalledTimes(2);
    expect(within(table).queryByText("0901111111")).toBeNull();
  });

  it("xóa nhân viên qua AI chỉ làm mới bảng nhân viên sau trạng thái executed", async () => {
    const list = vi.fn()
      .mockResolvedValueOnce({ items: [{ id: "employee-1", employeeCode: "NV001", fullName: "Nguyễn Văn A" }] })
      .mockResolvedValueOnce({ items: [] });
    const otherList = vi.fn().mockResolvedValue({ items: [{ id: "material-1", name: "Vật tư" }] });
    const component: NormalizedComponent = {
      id: "employee-delete-list", type: "table", componentVersion: 1,
      featureId: "hr.employees", resource: "employees", zone: "main", order: 0, hidden: false,
    };
    mockProposeAiAction.mockResolvedValueOnce({
      ok: true,
      data: employeeProposal({
        tool: "employees.soft_delete",
        operation: "delete",
        targetId: "employee-1",
        payload: { reason: "Đã nghỉ việc" },
        expectedVersion: 1,
        beforeSnapshot: { employeeCode: "NV001", lockVersion: 1 },
        preview: {
          before: { employeeCode: "NV001", lockVersion: 1 },
          after: { employeeCode: "NV001", lockVersion: 1, deleted: true },
          diff: [{ field: "deleted", before: false, after: true }],
        },
      }),
    });
    mockConfirmAiAction.mockResolvedValueOnce({ ok: true, data: { status: "executed" } });
    render(<>
      <div data-testid="other-ui"><input aria-label="Không liên quan" defaultValue="giữ nguyên" /></div>
      <TableComponent component={component} dataSource={{ list } as unknown as DataSource} appId={ERP_ID} />
      <TableComponent component={{ ...component, id: "material-list", resource: "materials", featureId: "inventory.materials" }}
        dataSource={{ list: otherList } as unknown as DataSource} appId={ERP_ID} />
      <AssistantView initialApps={[{ id: ERP_ID, name: "ERP Vật tư", version: 1 }]} />
    </>);
    const table = screen.getByTestId("table-employee-delete-list");
    expect((await within(table).findAllByText("NV001")).length).toBeGreaterThan(0);
    expect((await within(screen.getByTestId("table-material-list")).findAllByText("Vật tư")).length).toBeGreaterThan(0);
    const otherUi = screen.getByTestId("other-ui");
    const textarea = screen.getByTestId("assistant-query-input");
    // Bare delete text is deliberately not routed to the planner.
    fireEvent.change(textarea, { target: { value: "Thêm nhân viên mới mã NV001 tên Nguyễn Văn A" } });
    fireEvent.keyDown(textarea, { key: "Enter", shiftKey: false });
    expect(await screen.findByText("Xác nhận xóa")).toBeTruthy();
    expect(list).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText("Xác nhận xóa"));
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
    expect(within(table).queryByText("NV001")).toBeNull();
    expect(otherList).toHaveBeenCalledTimes(1);
    expect(otherUi).toBe(screen.getByTestId("other-ui"));
  });

  it("xóa nhân viên đang chờ phê duyệt không làm mới bảng", async () => {
    const list = vi.fn().mockResolvedValue({
      items: [{ id: "employee-1", employeeCode: "NV001", fullName: "Nguyễn Văn A" }],
    });
    const component: NormalizedComponent = {
      id: "employee-pending-delete-list", type: "table", componentVersion: 1,
      featureId: "hr.employees", resource: "employees", zone: "main", order: 0, hidden: false,
    };
    mockProposeAiAction.mockResolvedValueOnce({
      ok: true,
      data: employeeProposal({
        tool: "employees.soft_delete",
        operation: "delete",
        targetId: "employee-1",
        payload: { reason: "Đã nghỉ việc" },
        expectedVersion: 1,
        preview: { before: { employeeCode: "NV001" }, after: { deleted: true },
          diff: [{ field: "deleted", before: false, after: true }] },
      }),
    });
    mockConfirmAiAction.mockResolvedValueOnce({ ok: true, data: { status: "pending_approval" } });
    render(<>
      <TableComponent component={component} dataSource={{ list } as unknown as DataSource} appId={ERP_ID} />
      <AssistantView initialApps={[{ id: ERP_ID, name: "ERP Vật tư", version: 1 }]} />
    </>);
    const table = screen.getByTestId("table-employee-pending-delete-list");
    expect((await within(table).findAllByText("NV001")).length).toBeGreaterThan(0);
    const textarea = screen.getByTestId("assistant-query-input");
    fireEvent.change(textarea, { target: { value: "Thêm nhân viên mới mã NV001 tên Nguyễn Văn A" } });
    fireEvent.keyDown(textarea, { key: "Enter", shiftKey: false });
    fireEvent.click(await screen.findByText("Xác nhận xóa"));
    await waitFor(() => expect(mockConfirmAiAction).toHaveBeenCalledOnce());
    expect((await screen.findAllByText(/chờ phê duyệt cấp 2/)).length).toBeGreaterThan(0);
    expect(list).toHaveBeenCalledTimes(1);
    expect(within(table).getAllByText("NV001").length).toBeGreaterThan(0);
  });

  it("sau phê duyệt cấp 2, bảng nhân viên tự cập nhật mà không tải trang", async () => {
    const list = vi.fn()
      .mockResolvedValueOnce({ items: [{ id: "employee-1", employeeCode: "NV001", fullName: "Nguyễn Văn A" }] })
      .mockResolvedValueOnce({ items: [] });
    const otherList = vi.fn().mockResolvedValue({ items: [{ id: "material-1", name: "Vật tư" }] });
    const component: NormalizedComponent = {
      id: "employee-approved-delete-list", type: "table", componentVersion: 1,
      featureId: "hr.employees", resource: "employees", zone: "main", order: 0, hidden: false,
    };
    const proposed = employeeProposal({
      tool: "employees.soft_delete",
      operation: "delete",
      targetId: "employee-1",
      payload: { reason: "Đã nghỉ việc" },
      expectedVersion: 1,
      preview: { before: { employeeCode: "NV001" }, after: { deleted: true },
        diff: [{ field: "deleted", before: false, after: true }] },
    });
    mockProposeAiAction.mockResolvedValueOnce({ ok: true, data: proposed });
    mockConfirmAiAction.mockResolvedValueOnce({ ok: true, data: { status: "pending_approval" } });
    mockGetAiAction.mockResolvedValueOnce({ ok: true, data: { ...proposed, status: "executed" } });
    render(<>
      <div data-testid="other-ui"><input aria-label="Không liên quan" defaultValue="giữ nguyên" /></div>
      <TableComponent component={component} dataSource={{ list } as unknown as DataSource} appId={ERP_ID} />
      <TableComponent component={{ ...component, id: "materials-approved-list", resource: "materials", featureId: "inventory.materials" }}
        dataSource={{ list: otherList } as unknown as DataSource} appId={ERP_ID} />
      <AssistantView initialApps={[{ id: ERP_ID, name: "ERP Vật tư", version: 1 }]} />
    </>);
    const table = screen.getByTestId("table-employee-approved-delete-list");
    expect((await within(table).findAllByText("NV001")).length).toBeGreaterThan(0);
    const otherUi = screen.getByTestId("other-ui");
    const textarea = screen.getByTestId("assistant-query-input");
    fireEvent.change(textarea, { target: { value: "Thêm nhân viên mới mã NV001 tên Nguyễn Văn A" } });
    fireEvent.keyDown(textarea, { key: "Enter", shiftKey: false });
    fireEvent.click(await screen.findByText("Xác nhận xóa"));
    await waitFor(() => expect(mockGetAiAction).toHaveBeenCalledWith(ERP_ID, PROPOSAL_ID));
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
    expect(within(table).queryByText("NV001")).toBeNull();
    expect(otherList).toHaveBeenCalledTimes(1);
    expect(otherUi).toBe(screen.getByTestId("other-ui"));
  });

  it("xác nhận chờ phê duyệt cấp 2 hiển thị trạng thái chờ duyệt và tin nhắn kết quả", async () => {
    mockConfirmAiAction.mockResolvedValueOnce({
      ok: true,
      data: { status: "pending_approval" },
    });
    await openEmployeePreview();

    fireEvent.click(screen.getByText("Xác nhận tạo"));

    await waitFor(() => {
      expect(screen.queryByText("Xác nhận tạo")).toBeNull();
    });
    const card = screen.getByTestId("assistant-action-preview");
    expect(card.textContent).toContain("chờ phê duyệt");
    const resultCards = screen.getAllByTestId("assistant-answered-card");
    expect(
      resultCards.some((c) => c.textContent?.includes("chờ phê duyệt cấp 2")),
    ).toBe(true);
  });

  it("xác nhận thất bại đánh dấu thẻ failed, ẩn nút, thêm tin nhắn lỗi vào chat", async () => {
    mockConfirmAiAction.mockResolvedValueOnce({
      ok: false,
      error: "Hệ thống bận, thử lại sau.",
    });
    await openEmployeePreview();

    fireEvent.click(screen.getByText("Xác nhận tạo"));

    await waitFor(() => {
      expect(screen.queryByText("Xác nhận tạo")).toBeNull();
    });
    expect(screen.queryByText("Huỷ")).toBeNull();
    const card = screen.getByTestId("assistant-action-preview");
    expect(card.textContent).toContain("Hệ thống bận, thử lại sau.");
    expect(screen.getByTestId("assistant-error-card")).toBeTruthy();
    expect(screen.getByTestId("assistant-error-card").textContent).toContain(
      "Hệ thống bận, thử lại sau.",
    );
  });

  it("huỷ đề xuất gọi cancelAiAction và ẩn nút trên thẻ", async () => {
    mockCancelAiAction.mockResolvedValueOnce({
      ok: true,
      data: { status: "cancelled" },
    });
    await openEmployeePreview();

    fireEvent.click(screen.getByText("Huỷ"));

    await waitFor(() => {
      expect(mockCancelAiAction).toHaveBeenCalledWith(ERP_ID, PROPOSAL_ID);
    });
    await waitFor(() => {
      expect(screen.queryByText("Xác nhận tạo")).toBeNull();
    });
    expect(screen.queryByText("Huỷ")).toBeNull();
    expect(screen.getByTestId("assistant-action-preview").textContent).toContain(
      "Đã huỷ",
    );
  });

  it("sửa trường rồi xác nhận thì re-propose với giá trị mới rồi mới confirm bản mới", async () => {
    const freshId = "70000000-0000-4000-8000-000000000007";
    const freshChecksum = "b".repeat(64);
    await openEmployeePreview();

    mockProposeAiAction.mockResolvedValueOnce({
      ok: true,
      data: employeeProposal({
        id: freshId,
        proposalChecksum: freshChecksum,
        idempotencyKey: "key-2",
        payload: { employeeCode: "NV002", fullName: "Nguyễn Văn A" },
        preview: {
          before: null,
          after: { employeeCode: "NV002", fullName: "Nguyễn Văn A" },
          diff: [
            { field: "employeeCode", before: null, after: "NV002" },
            { field: "fullName", before: null, after: "Nguyễn Văn A" },
          ],
        },
      }),
    });
    mockConfirmAiAction.mockResolvedValueOnce({
      ok: true,
      data: { status: "executed" },
    });

    fireEvent.change(
      screen.getByTestId("assistant-action-preview-field-employeeCode"),
      { target: { value: "NV002" } },
    );
    fireEvent.click(screen.getByText("Xác nhận tạo"));

    await waitFor(() => {
      expect(mockProposeAiAction).toHaveBeenNthCalledWith(2, ERP_ID, {
        conversationId: "conversation-test",
        plan: {
          tool: "employees.create",
          targetId: null,
          expectedVersion: null,
          payload: { employeeCode: "NV002", fullName: "Nguyễn Văn A" },
        },
      });
    });
    await waitFor(() => {
      expect(mockConfirmAiAction).toHaveBeenCalledWith(
        ERP_ID,
        freshId,
        freshChecksum,
        "key-2",
      );
    });
    // Không bao giờ confirm bản đề xuất cũ đã bị sửa.
    expect(mockConfirmAiAction).not.toHaveBeenCalledWith(
      ERP_ID,
      PROPOSAL_ID,
      PROPOSAL_CHECKSUM,
      expect.anything(),
    );
  });

  it("sửa trường thành rỗng thì báo lỗi inline, không gọi server", async () => {
    await openEmployeePreview();

    fireEvent.change(
      screen.getByTestId("assistant-action-preview-field-employeeCode"),
      { target: { value: "   " } },
    );
    fireEvent.click(screen.getByText("Xác nhận tạo"));

    await waitFor(() => {
      expect(screen.getByTestId("assistant-action-preview-field-error")).toBeTruthy();
    });
    expect(mockProposeAiAction).toHaveBeenCalledTimes(1);
    expect(mockConfirmAiAction).not.toHaveBeenCalled();
    expect(screen.getByText("Xác nhận tạo")).toBeTruthy();
  });

  it("đề xuất mới thay thế đề xuất đang chờ cũ, ẩn nút của thẻ cũ", async () => {
    await openEmployeePreview();

    mockProposeAiAction.mockResolvedValueOnce({
      ok: true,
      data: employeeProposal({
        id: "70000000-0000-4000-8000-000000000007",
        proposalChecksum: "b".repeat(64),
        idempotencyKey: "key-2",
        payload: { employeeCode: "NV002", fullName: "Nguyễn Văn B" },
        preview: {
          before: null,
          after: { employeeCode: "NV002", fullName: "Nguyễn Văn B" },
          diff: [
            { field: "employeeCode", before: null, after: "NV002" },
            { field: "fullName", before: null, after: "Nguyễn Văn B" },
          ],
        },
      }),
    });

    const textarea = screen.getByTestId("assistant-query-input");
    fireEvent.change(textarea, {
      target: { value: "Thêm nhân viên mới mã NV002 tên Nguyễn Văn B" },
    });
    fireEvent.keyDown(textarea, { key: "Enter", shiftKey: false });

    await waitFor(() => {
      expect(mockProposeAiAction).toHaveBeenCalledTimes(2);
    });
    await waitFor(() => {
      expect(screen.getAllByTestId("assistant-action-preview")).toHaveLength(2);
    });
    // Chỉ thẻ mới còn nút xác nhận.
    expect(screen.getAllByText("Xác nhận tạo")).toHaveLength(1);
    const cards = screen.getAllByTestId("assistant-action-preview");
    expect(cards[0].textContent).toContain("Đã thay bằng bản xem trước mới hơn.");
    expect(cards[1].textContent).toContain("NV002");
  });

  it("đề xuất hết hạn thì không confirm, ẩn nút, báo hết hạn", async () => {
    mockProposeAiAction.mockResolvedValueOnce({
      ok: true,
      data: employeeProposal({
        expiresAt: new Date(Date.now() - 60_000).toISOString(),
      }),
    });

    render(
      <AssistantView
        initialApps={[{ id: ERP_ID, name: "ERP Vật tư", version: 1 }]}
      />,
    );

    const textarea = screen.getByTestId("assistant-query-input");
    fireEvent.change(textarea, {
      target: { value: "Thêm nhân viên mới mã NV001 tên Nguyễn Văn A" },
    });
    fireEvent.keyDown(textarea, { key: "Enter", shiftKey: false });

    await waitFor(() => {
      expect(screen.getByTestId("assistant-action-preview")).toBeTruthy();
    });
    fireEvent.click(screen.getByText("Xác nhận tạo"));

    await waitFor(() => {
      expect(screen.queryByText("Xác nhận tạo")).toBeNull();
    });
    expect(mockConfirmAiAction).not.toHaveBeenCalled();
    expect(screen.getByTestId("assistant-action-preview").textContent).toContain(
      "hết hạn",
    );
  });

  it("sửa employees.update thì re-propose chỉ gửi workEmail/workPhone, không gửi toàn bộ body đã gộp", async () => {
    const freshId = "70000000-0000-4000-8000-000000000007";
    const freshChecksum = "b".repeat(64);
    mockProposeAiAction.mockResolvedValueOnce({
      ok: true,
      data: employeeUpdateProposal(),
    });

    render(
      <AssistantView
        initialApps={[{ id: ERP_ID, name: "ERP Vật tư", version: 1 }]}
      />,
    );

    const textarea = screen.getByTestId("assistant-query-input");
    fireEvent.change(textarea, {
      target: { value: "Sửa thông tin nhân viên mã NV001 số điện thoại 0909999999" },
    });
    fireEvent.keyDown(textarea, { key: "Enter", shiftKey: false });

    await waitFor(() => {
      expect(screen.getByTestId("assistant-action-preview")).toBeTruthy();
    });

    // Các trường đã gộp từ bản ghi (mã, tên, phòng ban...) không sửa được:
    // plan gốc của model chỉ có liên hệ, server sẽ từ chối field lạ.
    expect(
      screen.queryByTestId("assistant-action-preview-field-employeeCode"),
    ).toBeNull();
    expect(
      screen.getByTestId("assistant-action-preview-field-workPhone"),
    ).toBeTruthy();

    mockProposeAiAction.mockResolvedValueOnce({
      ok: true,
      data: employeeUpdateProposal({
        id: freshId,
        proposalChecksum: freshChecksum,
        idempotencyKey: "key-2",
        payload: {
          employeeCode: "NV001",
          fullName: "Nguyễn Văn A",
          workEmail: "a@congty.vn",
          workPhone: "0909999999",
          departmentRef: null,
          positionRef: null,
          approverMembershipId: null,
          employmentStatus: "active",
          effectiveFrom: "2026-12-07",
          effectiveTo: null,
        },
        preview: {
          before: {
            employeeCode: "NV001",
            fullName: "Nguyễn Văn A",
            workEmail: "a@congty.vn",
            workPhone: "0901111111",
            departmentRef: null,
            positionRef: null,
            employmentStatus: "active",
            effectiveFrom: "2026-12-07",
            effectiveTo: null,
          },
          after: {
            employeeCode: "NV001",
            fullName: "Nguyễn Văn A",
            workEmail: "a@congty.vn",
            workPhone: "0909999999",
            departmentRef: null,
            positionRef: null,
            employmentStatus: "active",
            effectiveFrom: "2026-12-07",
            effectiveTo: null,
          },
          diff: [
            { field: "employeeCode", before: "NV001", after: "NV001" },
            { field: "fullName", before: "Nguyễn Văn A", after: "Nguyễn Văn A" },
            { field: "workEmail", before: "a@congty.vn", after: "a@congty.vn" },
            { field: "workPhone", before: "0901111111", after: "0909999999" },
          ],
        },
      }),
    });
    mockConfirmAiAction.mockResolvedValueOnce({
      ok: true,
      data: { status: "executed" },
    });

    fireEvent.change(
      screen.getByTestId("assistant-action-preview-field-workPhone"),
      { target: { value: "0909999999" } },
    );
    fireEvent.click(screen.getByText("Xác nhận sửa"));

    await waitFor(() => {
      expect(mockProposeAiAction).toHaveBeenNthCalledWith(2, ERP_ID, {
        conversationId: "conversation-test",
        plan: {
          tool: "employees.update",
          targetId: EMPLOYEE_UPDATE_TARGET_ID,
          expectedVersion: 3,
          payload: { workEmail: "a@congty.vn", workPhone: "0909999999" },
        },
      });
    });
    await waitFor(() => {
      expect(mockConfirmAiAction).toHaveBeenCalledWith(
        ERP_ID,
        freshId,
        freshChecksum,
        "key-2",
      );
    });
  });

  it("sửa trường trong đề xuất gộp thì re-propose dạng batch, giữ nguyên các mục còn lại", async () => {
    const freshId = "70000000-0000-4000-8000-000000000007";
    const freshChecksum = "b".repeat(64);
    mockProposeAiAction.mockResolvedValueOnce({
      ok: true,
      data: materialBatchProposal(),
    });

    render(
      <AssistantView
        initialApps={[{ id: ERP_ID, name: "ERP Vật tư", version: 1 }]}
      />,
    );

    const textarea = screen.getByTestId("assistant-query-input");
    fireEvent.change(textarea, {
      target: { value: "Tạo vật tư mã VT001 tên Ốc vít đơn vị cái" },
    });
    fireEvent.keyDown(textarea, { key: "Enter", shiftKey: false });

    await waitFor(() => {
      expect(screen.getByTestId("assistant-action-preview")).toBeTruthy();
    });

    const batchItems = materialBatchProposal().batchItems as unknown[];
    mockProposeAiAction.mockResolvedValueOnce({
      ok: true,
      data: materialBatchProposal({
        id: freshId,
        proposalChecksum: freshChecksum,
        idempotencyKey: "key-2",
        payload: { sku: "VT001", name: "Ốc vít M6", unit: "cái" },
        preview: {
          before: null,
          after: { sku: "VT001", name: "Ốc vít M6", unit: "cái" },
          diff: [
            { field: "sku", before: null, after: "VT001" },
            { field: "name", before: null, after: "Ốc vít M6" },
            { field: "unit", before: null, after: "cái" },
          ],
        },
      }),
    });
    mockConfirmAiAction.mockResolvedValueOnce({
      ok: true,
      data: { status: "executed" },
    });

    fireEvent.change(
      screen.getByTestId("assistant-action-preview-field-name"),
      { target: { value: "Ốc vít M6" } },
    );
    fireEvent.click(screen.getByText("Xác nhận tạo"));

    await waitFor(() => {
      expect(mockProposeAiAction).toHaveBeenNthCalledWith(2, ERP_ID, {
        conversationId: "conversation-test",
        batch: [
          {
            tool: "materials.create",
            targetId: null,
            expectedVersion: null,
            payload: { sku: "VT001", name: "Ốc vít M6", unit: "cái" },
          },
          ...batchItems,
        ],
      });
    });
    await waitFor(() => {
      expect(mockConfirmAiAction).toHaveBeenCalledWith(
        ERP_ID,
        freshId,
        freshChecksum,
        "key-2",
      );
    });
  });

  it("huỷ thất bại thì vẫn ẩn thẻ và báo lỗi vào chat", async () => {
    mockCancelAiAction.mockResolvedValueOnce({
      ok: false,
      error: "Máy chủ bận, thử lại sau.",
    });
    await openEmployeePreview();

    fireEvent.click(screen.getByText("Huỷ"));

    await waitFor(() => {
      expect(mockCancelAiAction).toHaveBeenCalledWith(ERP_ID, PROPOSAL_ID);
    });
    await waitFor(() => {
      expect(screen.queryByText("Xác nhận tạo")).toBeNull();
    });
    expect(screen.queryByText("Huỷ")).toBeNull();
    expect(screen.getByTestId("assistant-action-preview").textContent).toContain(
      "Đã ẩn bản xem trước",
    );
    expect(screen.getByTestId("assistant-error-card").textContent).toContain(
      "Máy chủ bận, thử lại sau.",
    );
  });

  it("đang tải đề xuất mới thì nút trên thẻ đang chờ bị vô hiệu", async () => {
    await openEmployeePreview();

    let resolveSecond: (value: unknown) => void = () => {};
    const secondProposal = new Promise((resolve) => {
      resolveSecond = resolve;
    });
    mockProposeAiAction.mockReturnValueOnce(secondProposal);

    const textarea = screen.getByTestId("assistant-query-input");
    fireEvent.change(textarea, {
      target: { value: "Thêm nhân viên mới mã NV002 tên Nguyễn Văn B" },
    });
    fireEvent.keyDown(textarea, { key: "Enter", shiftKey: false });

    await waitFor(() => {
      expect(screen.getByText("Xác nhận tạo")).toBeDisabled();
    });
    expect(screen.getByText("Huỷ")).toBeDisabled();

    resolveSecond({
      ok: true,
      data: employeeProposal({
        id: "70000000-0000-4000-8000-000000000007",
        proposalChecksum: "b".repeat(64),
        idempotencyKey: "key-2",
        payload: { employeeCode: "NV002", fullName: "Nguyễn Văn B" },
        preview: {
          before: null,
          after: { employeeCode: "NV002", fullName: "Nguyễn Văn B" },
          diff: [
            { field: "employeeCode", before: null, after: "NV002" },
            { field: "fullName", before: null, after: "Nguyễn Văn B" },
          ],
        },
      }),
    });

    await waitFor(() => {
      expect(screen.getAllByTestId("assistant-action-preview")).toHaveLength(2);
    });
  });

  it("tiêu đề trường hiển thị tiếng Việt như form bên ngoài, không phải tên biến", async () => {
    await openFullEmployeePreview();

    const card = screen.getByTestId("assistant-action-preview");
    // Mỗi nhãn xuất hiện 2 lần: một ở danh sách thay đổi, một ở "Sau khi xác nhận".
    for (const label of [
      "Mã nhân viên",
      "Họ và tên",
      "Email công việc",
      "Số điện thoại",
      "Phòng ban",
      "Chức vụ",
      "Hiệu lực từ",
      "Hiệu lực đến",
    ]) {
      expect(screen.getAllByText(label)).toHaveLength(2);
    }
    // Tên biến thô không được xuất hiện dưới dạng chữ hiển thị.
    for (const raw of [
      "employeeCode",
      "fullName",
      "workEmail",
      "workPhone",
      "departmentRef",
      "positionRef",
      "effectiveFrom",
      "effectiveTo",
    ]) {
      expect(screen.queryByText(raw)).toBeNull();
    }
    expect(card.textContent).toContain("Nguyễn Văn An");
    expect(card.textContent).toContain("NV-TEST-01");
  });

  it("ngày hiển thị dạng Việt Nam ở phần chỉ đọc, ô nhập vẫn giữ giá trị thô", async () => {
    await openFullEmployeePreview();

    // Phần "Sau khi xác nhận" chỉ đọc: ngày hiệu lực thành 07/12/2026.
    const card = screen.getByTestId("assistant-action-preview");
    expect(card.textContent).toContain("07/12/2026");
    expect(card.textContent).not.toContain("2026-12-07T10:00:00.000Z");
    // Ô nhập sửa vẫn giữ chuỗi ISO thô để payload re-propose không đổi.
    expect(
      (
        screen.getByTestId(
          "assistant-action-preview-field-effectiveFrom",
        ) as HTMLInputElement
      ).value,
    ).toBe("2026-12-07T10:00:00.000Z");
  });

  it("dấu + của dòng thay đổi nằm trong cột riêng, không đè lên nhãn", async () => {
    await openFullEmployeePreview();

    const card = screen.getByTestId("assistant-action-preview");
    const diffList = card.querySelector(".assistant-action-preview-diff");
    expect(diffList).toBeTruthy();
    // Class này là móc nối với lưới 3 cột (cột dấu 20px) trong workspace.css.
    expect(diffList!.className).toContain("assistant-action-preview-diff");
    const rows = Array.from(diffList!.children);
    expect(rows).toHaveLength(8);
    rows.forEach((row) => {
      const marker = row.firstElementChild;
      expect(marker).toBeTruthy();
      expect(
        marker!.classList.contains("assistant-action-preview-diff-marker"),
      ).toBe(true);
      // Nhãn nằm ở cột sau marker, là phần tử riêng — không bị đè.
      expect(row.children[1].classList.contains("assistant-action-preview-field")).toBe(
        true,
      );
      expect(window.getComputedStyle(marker!).position).not.toBe("absolute");
    });
    // Chỉ hàng thực sự thêm giá trị mới có dấu "+"; hàng không đổi
    // (effectiveTo null → null) giữ ô dấu trống để không ghi sai thay đổi.
    const labelOf = (row: Element) => row.children[1].textContent;
    expect(
      rows.find((row) => labelOf(row) === "Mã nhân viên")!.firstElementChild!
        .textContent,
    ).toBe("+");
    expect(
      rows.find((row) => labelOf(row) === "Hiệu lực đến")!.firstElementChild!
        .textContent,
    ).toBe("");
  });

  it("Enter với câu hỏi thường vẫn đi hỏi đáp, không mở xem trước", async () => {
    mockAskAction.mockResolvedValueOnce({
      ok: true,
      response: { status: "no_evidence", citations: [] },
    });

    render(
      <AssistantView
        initialApps={[{ id: ERP_ID, name: "ERP Vật tư", version: 1 }]}
      />,
    );

    const textarea = screen.getByTestId("assistant-query-input");
    fireEvent.change(textarea, { target: { value: "Tồn kho tính thế nào?" } });
    fireEvent.keyDown(textarea, { key: "Enter", shiftKey: false });

    await waitFor(() => {
      expect(mockAskAction).toHaveBeenCalled();
    });
    expect(mockProposeAiAction).not.toHaveBeenCalled();
    expect(screen.queryByTestId("assistant-action-preview")).toBeNull();
  });

  it("Enter với câu xóa không tạo đề xuất, và thiếu thông tin thì báo bổ sung thay vì hỏi đáp", async () => {
    mockAskAction.mockResolvedValueOnce({
      ok: true,
      response: { status: "no_evidence", citations: [] },
    });
    mockProposeAiAction.mockResolvedValueOnce({
      ok: false,
      error: "Thiếu thông tin.",
      code: "AI_WRITE_MISSING_FIELDS",
    });

    render(
      <AssistantView
        initialApps={[{ id: ERP_ID, name: "ERP Vật tư", version: 1 }]}
      />,
    );

    const textarea = screen.getByTestId("assistant-query-input");
    fireEvent.change(textarea, { target: { value: "Xóa nhân viên NV-1" } });
    fireEvent.keyDown(textarea, { key: "Enter", shiftKey: false });

    await waitFor(() => {
      expect(mockAskAction).toHaveBeenCalled();
    });
    expect(mockProposeAiAction).not.toHaveBeenCalled();

    fireEvent.change(textarea, { target: { value: "Thêm nhân viên mới" } });
    fireEvent.keyDown(textarea, { key: "Enter", shiftKey: false });

    await waitFor(() => {
      expect(mockProposeAiAction).toHaveBeenCalledTimes(1);
    });
    // Thiếu mã/tên: báo bổ sung, không hỏi đáp thêm lần nữa.
    expect(mockAskAction).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("assistant-action-preview")).toBeNull();
  });

  it("Shift+Enter với câu tạo mới chỉ xuống dòng, không propose cũng không hỏi", async () => {
    render(
      <AssistantView
        initialApps={[{ id: ERP_ID, name: "ERP Vật tư", version: 1 }]}
      />,
    );

    const textarea = screen.getByTestId("assistant-query-input");
    fireEvent.change(textarea, {
      target: { value: "Thêm nhân viên mới mã NV001 tên Nguyễn Văn A" },
    });
    fireEvent.keyDown(textarea, { key: "Enter", shiftKey: true });

    expect(mockProposeAiAction).not.toHaveBeenCalled();
    expect(mockAskAction).not.toHaveBeenCalled();
    expect(screen.queryByTestId("assistant-action-preview")).toBeNull();
  });

  it("Enter mà server báo không phải thao tác ghi thì quay lại hỏi đáp", async () => {
    mockProposeAiAction.mockResolvedValueOnce({
      ok: false,
      error: "Không phải thao tác ghi.",
      code: "AI_WRITE_INTENT_UNCLEAR",
    });
    mockAskAction.mockResolvedValueOnce({
      ok: true,
      response: { status: "no_evidence", citations: [] },
    });

    render(
      <AssistantView
        initialApps={[{ id: ERP_ID, name: "ERP Vật tư", version: 1 }]}
      />,
    );

    const textarea = screen.getByTestId("assistant-query-input");
    fireEvent.change(textarea, {
      target: { value: "Thêm nhân viên mới mã NV001 tên Nguyễn Văn A" },
    });
    fireEvent.keyDown(textarea, { key: "Enter", shiftKey: false });

    await waitFor(() => {
      expect(mockAskAction).toHaveBeenCalled();
    });
    expect(mockProposeAiAction).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("assistant-action-preview")).toBeNull();
  });

  it("bấm Xác nhận tạo mới gọi confirm với proposalId + checksum", async () => {
    mockProposeAiAction.mockResolvedValueOnce({
      ok: true,
      data: {
        id: "60000000-0000-4000-8000-000000000006",
        tool: "employees.create",
        domain: "employees",
        operation: "create",
        targetId: null,
        payload: { employeeCode: "NV001", fullName: "Nguyễn Văn A" },
        batchItems: null,
        beforeSnapshot: null,
        expectedVersion: null,
        proposalChecksum: "a".repeat(64),
        idempotencyKey: "key-1",
        status: "proposed",
        expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
        preview: {
          before: null,
          after: { employeeCode: "NV001", fullName: "Nguyễn Văn A" },
          diff: [{ field: "employeeCode", before: null, after: "NV001" }],
        },
      },
    });
    mockConfirmAiAction.mockResolvedValueOnce({
      ok: true,
      data: { status: "executed" },
    });

    render(
      <AssistantView
        initialApps={[{ id: ERP_ID, name: "ERP Vật tư", version: 1 }]}
      />,
    );

    const textarea = screen.getByTestId("assistant-query-input");
    fireEvent.change(textarea, {
      target: { value: "Thêm nhân viên mới mã NV001 tên Nguyễn Văn A" },
    });
    fireEvent.keyDown(textarea, { key: "Enter", shiftKey: false });

    await waitFor(() => {
      expect(screen.getByTestId("assistant-action-preview")).toBeTruthy();
    });
    fireEvent.click(screen.getByText("Xác nhận tạo"));

    await waitFor(() => {
      expect(mockConfirmAiAction).toHaveBeenCalledWith(
        ERP_ID,
        "60000000-0000-4000-8000-000000000006",
        "a".repeat(64),
        "key-1",
      );
    });
  });

  it("không hiển gợi ý mua hàng/kho cho app không phải HR và cho phép thu gọn lịch sử", async () => {
    render(<AssistantView initialApps={[{ id: ERP_ID, name: "ERP Vật tư", version: 1 }]} />);

    expect(screen.queryByText("Nhập kho khi nào?")).toBeNull();
    expect(screen.getByTestId("assistant-history-sidebar")).toBeTruthy();

    fireEvent.click(screen.getByTestId("assistant-history-collapse"));
    expect(screen.getByTestId("assistant-history-sidebar").className).toContain(
      "is-collapsed",
    );
  });

  it("giữ nguyên trạng thái thu gọn của lịch sử sau khi đóng nguồn", () => {
    render(<AssistantView initialApps={[{ id: ERP_ID, name: "ERP Vật tư", version: 1 }]} />);

    fireEvent.click(screen.getByTestId("assistant-history-collapse"));
    fireEvent.click(screen.getByTestId("assistant-sources-trigger"));
    fireEvent.click(screen.getByTestId("assistant-sources-trigger"));

    expect(screen.getByTestId("assistant-history-sidebar").className).toContain(
      "is-collapsed",
    );
  });
});
