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
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const mockAskAction = vi.fn();
const mockCreateConversationAction = vi.fn();
const mockGetConversationAction = vi.fn();
const mockListConversationsAction = vi.fn();
const mockGetAiSourceDetailAction = vi.fn();
const mockListAiSourcesAction = vi.fn();
const mockGetAiPolicyAction = vi.fn();
const mockProposeAiAction = vi.fn();
const mockConfirmAiAction = vi.fn();

vi.mock("../../lib/assistant/actions", () => ({
  askAction: (...args: unknown[]) => mockAskAction(...args),
  createConversationAction: (...args: unknown[]) => mockCreateConversationAction(...args),
  getConversationAction: (...args: unknown[]) => mockGetConversationAction(...args),
  listConversationsAction: (...args: unknown[]) => mockListConversationsAction(...args),
  getAiPolicyAction: (...args: unknown[]) => mockGetAiPolicyAction(...args),
  proposeAiAction: (...args: unknown[]) => mockProposeAiAction(...args),
  confirmAiAction: (...args: unknown[]) => mockConfirmAiAction(...args),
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
import * as assistantClient from "../../lib/assistant/client";

const ERP_ID = "11111111-1111-4111-8111-111111111111";
const CRM_ID = "22222222-2222-4222-8222-222222222222";

describe("AssistantView Component (F09 B13b)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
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
        expiresAt: "2026-12-07T06:00:00.000Z",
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
