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

"use client";

import React, { useEffect, useState } from "react";
import { useSurface } from "../workspace/SurfaceProvider";
import { buildSurfaceUrl } from "../../lib/surface";
import {
  listAiReaderRolesAction,
  listAiFilesAction,
  getAiSourceDetailAction,
  listAiSourcesAction,
  revokeAiSourceAction,
  selectAiFileSourceAction,
  selectPublishedConfigSourceAction,
  uploadAiFileAction,
  listBuilderAiSourcesAction,
  uploadBuilderAiFileAction,
  revokeBuilderAiSourceAction,
} from "../../lib/ai-sources/actions";
import {
  getAiPolicyAction,
  updateAiPolicyAction,
} from "../../lib/assistant/actions";
import type {
  AiTenantPolicy,
  AiTenantPolicyInput,
} from "../../lib/assistant/types";
import type {
  AiFileListItem,
  AiReaderRole,
  AiSourceDetail,
  AiSourceListItem,
  BuilderAiSourceItem,
} from "../../lib/ai-sources/types";
import type { BuilderTabId } from "../../lib/app-config/issue-messages";
import { getRoleLabel } from "../../lib/tenant/types";
import ConfirmDialog from "../common/ConfirmDialog";

export interface AiSourcesTabProps {
  appId: string;
  appName: string;
  /** Phiên bản đã xuất bản mới nhất (null nếu chưa xuất bản). */
  publishedVersion: number | null;
  isTenantAdmin: boolean;
  canEdit?: boolean;
  onJumpToTab: (tab: BuilderTabId) => void;
}

interface AddedSource {
  sourceId: string;
  version: number | null;
  kind?: "file" | "published_config";
  roleNames: string[];
  addedAt: string;
  status: "pending" | "active" | "revoked";
  jobStatus?: AiSourceListItem["latestJob"] extends infer T
    ? T extends { status: infer S }
      ? S
      : never
    : never;
}

const linkButtonStyle: React.CSSProperties = {
  background: "none",
  border: "none",
  padding: 0,
  color: "var(--ws-accent)",
  textDecoration: "underline",
  cursor: "pointer",
  font: "inherit",
};

function newKey(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return `ai-source-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Tên vai trò trong ACL thường là mã (buyer, approver...) nên ưu tiên nhãn tiếng Việt. */
function roleLabel(r: AiReaderRole): string {
  const vi = getRoleLabel(r.code);
  if (vi && vi !== r.code) return vi;
  return r.name && r.name !== r.code ? r.name : r.code;
}

function fileScanStatusVi(status: AiFileListItem["scanStatus"]): string {
  switch (status) {
    case "clean":
      return "Đã quét an toàn";
    case "pending":
      return "Đang quét an toàn";
    case "rejected":
      return "Tệp bị từ chối";
    case "failed":
      return "Quét tệp lỗi";
  }
}

function storageKey(appId: string): string {
  return `digix_ai_sources:${appId}`;
}

function loadAdded(appId: string): AddedSource[] {
  try {
    const raw = window.sessionStorage.getItem(storageKey(appId));
    const parsed = raw ? (JSON.parse(raw) as AddedSource[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveAdded(appId: string, items: AddedSource[]): void {
  try {
    window.sessionStorage.setItem(storageKey(appId), JSON.stringify(items));
  } catch {
    // Bỏ qua: chỉ là danh sách tiện tra cứu trong phiên.
  }
}

export default function AiSourcesTab({
  appId,
  appName,
  publishedVersion,
  isTenantAdmin,
  canEdit = false,
  onJumpToTab,
}: AiSourcesTabProps) {
  const { appUrl } = useSurface();
  const isPublished = publishedVersion !== null;
  const canLoadRoles = isPublished && isTenantAdmin;
  const [roles, setRoles] = useState<AiReaderRole[]>([]);
  const [selectedRoleIds, setSelectedRoleIds] = useState<string[]>([]);
  const [loadingRoles, setLoadingRoles] = useState(canLoadRoles);
  const [loadingSources, setLoadingSources] = useState(canLoadRoles);
  const [files, setFiles] = useState<AiFileListItem[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(canLoadRoles);
  const [selectedFileId, setSelectedFileId] = useState<string | null>(null);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitKey, setSubmitKey] = useState<string>("");
  // Thẻ này chỉ hiện sau khi người dùng bấm chọn (chạy ở trình duyệt) nên đọc sessionStorage ngay.
  const [added, setAdded] = useState<AddedSource[]>(() =>
    typeof window === "undefined" ? [] : loadAdded(appId),
  );
  const [pendingRevoke, setPendingRevoke] = useState<AddedSource | null>(null);
  const [isRevoking, setIsRevoking] = useState(false);
  const [sourceDetail, setSourceDetail] = useState<AiSourceDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [egressPolicy, setEgressPolicy] = useState<AiTenantPolicy | null>(null);
  const [loadingPolicy, setLoadingPolicy] = useState(isTenantAdmin);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [builderSources, setBuilderSources] = useState<BuilderAiSourceItem[]>([]);
  const [loadingBuilderSources, setLoadingBuilderSources] = useState(canEdit);
  const [uploadingBuilderSource, setUploadingBuilderSource] = useState(false);

  useEffect(() => {
    if (!canEdit) return;
    let active = true;
    void listBuilderAiSourcesAction(appId)
      .then((res) => {
        if (!active) return;
        if (res.ok) setBuilderSources(res.data ?? []);
        else setError(res.error || "Không thể tải nguồn AI Builder.");
      })
      .finally(() => {
        if (active) setLoadingBuilderSources(false);
      });
    return () => {
      active = false;
    };
  }, [appId, canEdit]);

  useEffect(() => {
    if (!canLoadRoles) return;
    let active = true;
    listAiReaderRolesAction(appId)
      .then((res) => {
        if (!active) return;
        if (!res.ok) {
          setError(res.error || "Không thể tải vai trò của ứng dụng.");
          setRoles([]);
          return;
        }
        // Giữ cả vai trò hệ thống (ví dụ Xuất bản): người quản trị thường mang vai trò này khi hỏi thử.
        const list = res.data ?? [];
        setRoles(list);
        setSelectedRoleIds(list.map((r) => r.id));
      })
      .catch(() => {
        if (active) setError("Không thể kết nối máy chủ để tải vai trò.");
      })
      .finally(() => {
        if (active) setLoadingRoles(false);
      });
    return () => {
      active = false;
    };
  }, [appId, canLoadRoles]);

  useEffect(() => {
    if (!canLoadRoles) return;
    let active = true;
    listAiFilesAction(appId)
      .then((res) => {
        if (!active) return;
        if (res.ok) setFiles(res.data ?? []);
        else setError(res.error || "Không thể tải danh sách tệp nguồn AI.");
      })
      .finally(() => {
        if (active) setLoadingFiles(false);
      });
    return () => {
      active = false;
    };
  }, [appId, canLoadRoles]);

  useEffect(() => {
    if (!isTenantAdmin) return;
    let active = true;
    void getAiPolicyAction(appId)
      .then((res) => {
        if (!active) return;
        if (res.ok) setEgressPolicy(res.data);
        else setError(res.error);
      })
      .finally(() => {
        if (active) setLoadingPolicy(false);
      });
    return () => {
      active = false;
    };
  }, [appId, isTenantAdmin]);

  useEffect(() => {
    if (!canLoadRoles) return;
    let active = true;
    listAiSourcesAction(appId)
      .then((res) => {
        if (!active || !res.ok) return;
        const persisted: AddedSource[] = (res.data ?? []).map((source) => ({
          sourceId: source.sourceId,
          version: source.version,
          kind: source.kind,
          roleNames: source.readerRoles.map((role) =>
            roleLabel({ ...role, isSystem: false }),
          ),
          addedAt: source.createdAt,
          status: source.status,
          jobStatus: source.latestJob?.status,
        }));
        setAdded((current) => {
          const persistedIds = new Set(persisted.map((source) => source.sourceId));
          const localPending = current.filter(
            (source) =>
              source.status === "pending" && !persistedIds.has(source.sourceId),
          );
          const merged = [...localPending, ...persisted];
          saveAdded(appId, merged);
          return merged;
        });
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoadingSources(false);
      });
    return () => {
      active = false;
    };
  }, [appId, canLoadRoles]);

  const toggleRole = (id: string) => {
    setSubmitKey("");
    setSelectedRoleIds((prev) =>
      prev.includes(id) ? prev.filter((r) => r !== id) : [...prev, id],
    );
  };

  const handleAdd = async () => {
    if (isSubmitting || selectedRoleIds.length === 0) return;
    const key = submitKey || newKey();
    setSubmitKey(key);
    setIsSubmitting(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await selectPublishedConfigSourceAction(
        appId,
        selectedRoleIds,
        key,
      );
      if (!res.ok || !res.data) {
        setError(res.error || "Không thể thêm nguồn cho trợ lý AI.");
        return;
      }
      const roleNames = roles
        .filter((r) => selectedRoleIds.includes(r.id))
        .map((r) => roleLabel(r));
      const item: AddedSource = {
        sourceId: res.data.sourceId,
        version: publishedVersion,
        kind: "published_config",
        roleNames,
        addedAt: new Date().toISOString(),
        status: "pending",
      };
      const next = [item, ...added.filter((a) => a.sourceId !== item.sourceId)];
      setAdded(next);
      saveAdded(appId, next);
      setSubmitKey("");
      setSuccessMsg(
        "Đã thêm nguồn. Hệ thống đang lập chỉ mục; trợ lý trả lời được sau khi xử lý xong (thường dưới một phút).",
      );
    } catch {
      setError("Không thể kết nối máy chủ để thêm nguồn.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUploadFile = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || uploadingFile) return;
    setUploadingFile(true);
    setError(null);
    setSuccessMsg(null);
    const form = new FormData();
    form.append("file", file, file.name);
    try {
      const res = await uploadAiFileAction(appId, form);
      if (!res.ok || !res.data) {
        setError(res.error || "Không thể tải tệp nguồn lên máy chủ.");
        return;
      }
      setFiles((current) => [
        res.data!,
        ...current.filter((item) => item.id !== res.data!.id),
      ]);
      setSelectedFileId(res.data.id);
      setSuccessMsg(
        "Đã tải tệp lên. Chọn vai trò đọc rồi thêm tệp làm nguồn AI.",
      );
    } catch {
      setError("Không thể kết nối máy chủ để tải tệp nguồn lên.");
    } finally {
      setUploadingFile(false);
    }
  };

  const handleAddFile = async () => {
    if (!selectedFileId || isSubmitting || selectedRoleIds.length === 0) return;
    const file = files.find((item) => item.id === selectedFileId);
    if (!file || file.scanStatus !== "clean") return;
    setIsSubmitting(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await selectAiFileSourceAction(
        appId,
        selectedFileId,
        selectedRoleIds,
        newKey(),
      );
      if (!res.ok || !res.data) {
        setError(res.error || "Không thể thêm tệp làm nguồn AI.");
        return;
      }
      const roleNames = roles
        .filter((r) => selectedRoleIds.includes(r.id))
        .map((r) => roleLabel(r));
      const item: AddedSource = {
        sourceId: res.data.sourceId,
        version: publishedVersion,
        kind: "file",
        roleNames,
        addedAt: new Date().toISOString(),
        status: "pending",
      };
      const next = [item, ...added.filter((a) => a.sourceId !== item.sourceId)];
      setAdded(next);
      saveAdded(appId, next);
      setSuccessMsg("Đã thêm tệp. Hệ thống đang lập chỉ mục nguồn AI.");
    } catch {
      setError("Không thể kết nối máy chủ để thêm tệp làm nguồn AI.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRevoke = async () => {
    if (!pendingRevoke || isRevoking) return;
    setIsRevoking(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await revokeAiSourceAction(
        appId,
        pendingRevoke.sourceId,
        newKey(),
      );
      if (!res.ok) {
        setError(res.error || "Không thể thu hồi nguồn AI.");
        return;
      }
      const next = added.map((a) =>
        a.sourceId === pendingRevoke.sourceId
          ? { ...a, status: "revoked" as const }
          : a,
      );
      setAdded(next);
      saveAdded(appId, next);
      setSuccessMsg("Đã thu hồi nguồn. Trợ lý không dùng nguồn này nữa.");
    } catch {
      setError("Không thể kết nối máy chủ để thu hồi nguồn.");
    } finally {
      setIsRevoking(false);
      setPendingRevoke(null);
    }
  };

  const handleDetail = async (sourceId: string) => {
    setLoadingDetail(true);
    setError(null);
    try {
      const res = await getAiSourceDetailAction(appId, sourceId);
      if (!res.ok || !res.data) {
        setError(res.error || "Không thể tải chi tiết nguồn AI.");
        return;
      }
      setSourceDetail(res.data);
    } catch {
      setError("Không thể kết nối máy chủ để tải chi tiết nguồn AI.");
    } finally {
      setLoadingDetail(false);
    }
  };

  const saveEgressPolicy = async (input: AiTenantPolicyInput) => {
    if (savingPolicy) return;
    setSavingPolicy(true);
    setError(null);
    const res = await updateAiPolicyAction(appId, input);
    if (!res.ok) setError(res.error);
    else {
      setEgressPolicy(res.data);
      setSuccessMsg("Đã lưu chính sách gửi dữ liệu AI cho doanh nghiệp.");
    }
    setSavingPolicy(false);
  };

  const handleBuilderSourceUpload = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || uploadingBuilderSource) return;
    setUploadingBuilderSource(true);
    setError(null);
    setSuccessMsg(null);
    const form = new FormData();
    form.append("file", file, file.name);
    try {
      const res = await uploadBuilderAiFileAction(appId, form);
      if (!res.ok || !res.data) {
        setError(res.error || "Không thể tải tài liệu AI Builder lên.");
        return;
      }
      setBuilderSources((current) => [
        res.data!,
        ...current.filter((item) => item.sourceId !== res.data!.sourceId),
      ]);
      setSuccessMsg(
        res.data.scanStatus === "clean"
          ? "Đã thêm tài liệu làm nguồn bổ sung cho AI Builder."
          : "Đã tải tài liệu. Hệ thống đang quét an toàn trước khi sử dụng.",
      );
    } catch {
      setError("Không thể kết nối máy chủ để tải tài liệu AI Builder.");
    } finally {
      setUploadingBuilderSource(false);
    }
  };

  const handleBuilderSourceRevoke = async (source: BuilderAiSourceItem) => {
    setError(null);
    setSuccessMsg(null);
    const res = await revokeBuilderAiSourceAction(appId, source.sourceId);
    if (!res.ok) {
      setError(res.error || "Không thể thu hồi tài liệu AI Builder.");
      return;
    }
    setBuilderSources((current) =>
      current.map((item) =>
        item.sourceId === source.sourceId ? { ...item, status: "revoked" } : item,
      ),
    );
    setSuccessMsg("Đã thu hồi tài liệu khỏi nguồn AI Builder.");
  };

  const effectivePolicy: AiTenantPolicy = egressPolicy ?? {
    tenantId: "",
    enabled: false,
    provider: "cloudflare",
    allowRuntimeData: false,
    allowFiles: false,
    allowPublishedConfig: false,
    updatedAt: "",
  };

  return (
    <div className="panel" data-testid="ai-sources-tab">
      <div className="panel-head">
        <div>
          <h2>Trợ lý AI</h2>
          <p>
            Chọn tài liệu mà trợ lý AI của &quot;{appName}&quot; được đọc để trả
            lời.
          </p>
        </div>
      </div>
      <div
        className="panel-body"
        style={{ display: "flex", flexDirection: "column", gap: 16 }}
      >
        <section
          data-testid="builder-ai-sources-panel"
          style={{
            border: "1px solid var(--ws-border)",
            borderRadius: 10,
            padding: 14,
            background: "var(--ws-bg-surface-2)",
          }}
        >
          <strong style={{ fontSize: 15 }}>Nguồn cho AI Builder</strong>
          <p style={{ margin: "5px 0 10px", fontSize: 13, color: "var(--ws-muted)" }}>
            AI Builder luôn đọc bản nháp hiện tại và Catalog Builder. Tài liệu
            nghiệp vụ chỉ là nguồn bổ sung tùy chọn để gợi ý sát quy trình riêng
            của doanh nghiệp hơn.
          </p>
          {!canEdit ? (
            <p style={{ margin: 0, fontSize: 13, color: "var(--ws-muted)" }}>
              Chỉ người có quyền sửa bản nháp mới được quản lý tài liệu nguồn Builder.
            </p>
          ) : (
            <>
              <label className="button secondary" style={{ display: "inline-flex" }}>
                {uploadingBuilderSource
                  ? "Đang tải..."
                  : "Tải tài liệu nghiệp vụ (tùy chọn)"}
                <input
                  type="file"
                  accept=".txt,text/plain"
                  hidden
                  disabled={uploadingBuilderSource}
                  onChange={(event) => void handleBuilderSourceUpload(event)}
                  data-testid="builder-ai-upload-input"
                />
              </label>
              {loadingBuilderSources ? (
                <p style={{ margin: "10px 0 0", fontSize: 13, color: "var(--ws-muted)" }}>
                  Đang tải danh sách tài liệu...
                </p>
              ) : builderSources.length === 0 ? (
                <p data-testid="builder-ai-sources-empty" style={{ margin: "10px 0 0", fontSize: 13, color: "var(--ws-muted)" }}>
                  Chưa có tài liệu bổ sung. AI vẫn hoạt động bằng bản nháp và
                  Catalog Builder.
                </p>
              ) : (
                <div style={{ display: "grid", gap: 8, marginTop: 10 }}>
                  {builderSources.map((source) => (
                    <div
                      key={source.sourceId}
                      data-testid={`builder-ai-source-${source.sourceId}`}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 10,
                        padding: "8px 10px",
                        border: "1px solid var(--ws-border)",
                        borderRadius: 8,
                      }}
                    >
                      <span>
                        <strong style={{ display: "block", fontSize: 13 }}>{source.originalName}</strong>
                        <span style={{ fontSize: 12, color: "var(--ws-muted)" }}>
                          {source.scanStatus === "clean"
                            ? "Sẵn sàng"
                            : source.scanStatus === "pending"
                              ? "Đang quét an toàn"
                              : "Không thể sử dụng"}
                          {source.status === "revoked" ? " · Đã thu hồi" : ""}
                        </span>
                      </span>
                      {source.status !== "revoked" && (
                        <button
                          type="button"
                          className="button secondary"
                          style={{ padding: "4px 10px", height: "auto", fontSize: 12, color: "var(--ws-danger)" }}
                          onClick={() => void handleBuilderSourceRevoke(source)}
                        >
                          Thu hồi
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </section>

        {isTenantAdmin && (
          <section
            data-testid="ai-egress-policy-panel"
            style={{
              border: "1px solid var(--ws-border)",
              borderRadius: 10,
              padding: 14,
              background: "var(--ws-bg-surface-2)",
            }}
          >
            <strong>Chính sách gửi dữ liệu AI</strong>
            <p style={{ margin: "5px 0 12px", fontSize: 12, color: "var(--ws-muted)" }}>
              Chỉ evidence đã qua kiểm quyền mới được gửi tới provider. Tắt policy sẽ chặn gọi provider theo tenant.
            </p>
            {loadingPolicy ? (
              <span style={{ fontSize: 13 }}>Đang tải chính sách...</span>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={effectivePolicy.enabled}
                    onChange={(event) =>
                      void saveEgressPolicy({
                        enabled: event.target.checked,
                        provider: effectivePolicy.provider,
                        allowRuntimeData: effectivePolicy.allowRuntimeData,
                        allowFiles: effectivePolicy.allowFiles,
                        allowPublishedConfig: effectivePolicy.allowPublishedConfig,
                      })
                    }
                    disabled={savingPolicy}
                  />
                  Cho phép AI gửi dữ liệu ra provider
                </label>
                {(
                  [
                    ["allowRuntimeData", "Dữ liệu nghiệp vụ động"],
                    ["allowPublishedConfig", "Cấu hình đã xuất bản"],
                    ["allowFiles", "Tệp nguồn"],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}>
                    <input
                      type="checkbox"
                      checked={effectivePolicy[key]}
                      onChange={(event) =>
                        void saveEgressPolicy({
                          enabled: effectivePolicy.enabled,
                          provider: effectivePolicy.provider,
                          allowRuntimeData: key === "allowRuntimeData" ? event.target.checked : effectivePolicy.allowRuntimeData,
                          allowFiles: key === "allowFiles" ? event.target.checked : effectivePolicy.allowFiles,
                          allowPublishedConfig: key === "allowPublishedConfig" ? event.target.checked : effectivePolicy.allowPublishedConfig,
                        })
                      }
                      disabled={savingPolicy || !effectivePolicy.enabled}
                    />
                    {label}
                  </label>
                ))}
                <span style={{ fontSize: 12, color: "var(--ws-muted)" }}>
                  Provider: {effectivePolicy.provider === "cloudflare" ? "Cloudflare" : "Gemini"} · {effectivePolicy.enabled ? "đang bật" : "đang tắt"}
                </span>
              </div>
            )}
          </section>
        )}
        <ol
          style={{
            listStyle: "decimal",
            margin: 0,
            paddingLeft: 20,
            fontSize: 13,
            lineHeight: 1.8,
          }}
          data-testid="ai-setup-steps"
        >
          <li>
            Ở thẻ{" "}
            <button
              type="button"
              style={linkButtonStyle}
              onClick={() => onJumpToTab("roles")}
            >
              Vai trò
            </button>
            , bật <strong>Dùng trợ lý AI</strong> cho vai trò được hỏi và{" "}
            <strong>Quản lý nguồn AI</strong> cho vai trò quản trị.
          </li>
          <li>
            <button
              type="button"
              style={linkButtonStyle}
              onClick={() => onJumpToTab("publish")}
            >
              Xuất bản
            </button>{" "}
            để quyền có hiệu lực.
          </li>
          <li>
            Gán các vai trò đó cho người dùng (kể cả bạn) ở thẻ{" "}
            {isTenantAdmin ? (
              <button
                type="button"
                style={linkButtonStyle}
                onClick={() => onJumpToTab("members")}
              >
                Thành viên
              </button>
            ) : (
              "Thành viên"
            )}
            .
          </li>
          <li>Chọn nguồn ở bên dưới.</li>
          <li>
            Hỏi ở mục{" "}
            <a href={buildSurfaceUrl(appUrl, `/app/${appId}/tro-ly`)}>Trợ lý AI</a> của ứng dụng
            (đăng nhập bằng tài khoản có vai trò được đọc nguồn).
          </li>
        </ol>

        {successMsg && (
          <div
            className="info-banner"
            role="status"
            style={{ margin: 0, borderColor: "var(--ws-success)" }}
            data-testid="ai-sources-success"
          >
            <span style={{ color: "var(--ws-success)" }}>{successMsg}</span>
          </div>
        )}
        {error && (
          <div
            className="info-banner"
            role="alert"
            style={{ margin: 0, borderColor: "var(--ws-danger)" }}
            data-testid="ai-sources-error"
          >
            <span style={{ color: "var(--ws-danger)" }}>{error}</span>
          </div>
        )}

        {!isPublished ? (
          <div
            className="info-banner"
            role="note"
            style={{ margin: 0 }}
            data-testid="ai-sources-unpublished"
          >
            Ứng dụng chưa có phiên bản đã xuất bản. Hãy xuất bản trước khi chọn
            nguồn cho trợ lý AI.
          </div>
        ) : !isTenantAdmin ? (
          <div
            className="info-banner"
            role="note"
            style={{ margin: 0 }}
            data-testid="ai-sources-admin-only"
          >
            Chỉ quản trị doanh nghiệp mới chọn được vai trò đọc nguồn.
          </div>
        ) : (
          <>
          <section
            data-testid="ai-source-file"
            style={{
              padding: 14,
              borderRadius: 10,
              border: "1px solid var(--ws-border)",
              background: "var(--ws-bg-surface-2)",
            }}
          >
            <strong style={{ fontSize: 14 }}>Tệp nguồn</strong>
            <p
              style={{
                margin: "4px 0 10px",
                fontSize: 12,
                color: "var(--ws-muted)",
              }}
            >
              Tải tệp văn bản UTF-8 (.txt) lên ứng dụng, chọn vai trò được đọc,
              rồi thêm tệp vào nguồn AI. Tệp phải quét an toàn và được lập chỉ
              mục trước khi trả lời.
            </p>
            <label className="button secondary" style={{ display: "inline-flex" }}>
              {uploadingFile ? "Đang tải..." : "Tải tệp lên"}
              <input
                type="file"
                accept=".txt,text/plain"
                hidden
                disabled={uploadingFile}
                onChange={(event) => void handleUploadFile(event)}
                data-testid="ai-upload-file-input"
              />
            </label>
            {loadingFiles ? (
              <p style={{ margin: "12px 0 0", fontSize: 13, color: "var(--ws-muted)" }}>
                Đang tải danh sách tệp...
              </p>
            ) : files.length === 0 ? (
              <p
                style={{ margin: "12px 0 0", fontSize: 13, color: "var(--ws-muted)" }}
                data-testid="ai-files-empty"
              >
                Chưa có tệp nguồn nào trong ứng dụng.
              </p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 12 }}>
                {files.map((file) => (
                  <label
                    key={file.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      padding: "8px 10px",
                      borderRadius: 8,
                      border: selectedFileId === file.id
                        ? "1px solid var(--ws-accent)"
                        : "1px solid var(--ws-border)",
                      cursor: "pointer",
                    }}
                  >
                    <input
                      type="radio"
                      name="ai-source-file"
                      checked={selectedFileId === file.id}
                      onChange={() => setSelectedFileId(file.id)}
                      data-testid={"ai-file-" + file.id}
                    />
                    <span style={{ flex: 1 }}>
                      <strong style={{ display: "block", fontSize: 13 }}>
                        {file.originalName}
                      </strong>
                      <span style={{ fontSize: 12, color: "var(--ws-muted)" }}>
                        {Math.max(1, Math.round(file.sizeBytes / 1024))} KB ·{" "}
                        {fileScanStatusVi(file.scanStatus)}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            )}
            <button
              type="button"
              className="button primary"
              onClick={() => void handleAddFile()}
              disabled={
                isSubmitting ||
                loadingFiles ||
                !selectedFileId ||
                selectedRoleIds.length === 0 ||
                files.find((file) => file.id === selectedFileId)?.scanStatus !== "clean"
              }
              style={{ marginTop: 12 }}
              data-testid="btn-add-file-source"
            >
              {isSubmitting ? "Đang thêm..." : "Dùng tệp này làm nguồn"}
            </button>
          </section>
          <section
            style={{
              padding: 14,
              borderRadius: 10,
              border: "1px solid var(--ws-border)",
              background: "var(--ws-bg-surface-2)",
            }}
            data-testid="ai-source-published-config"
          >
            <strong style={{ fontSize: 14 }}>
              Cấu hình đã xuất bản (phiên bản {publishedVersion})
            </strong>
            <p
              style={{
                margin: "4px 0 10px",
                fontSize: 12,
                color: "var(--ws-muted)",
              }}
            >
              Trợ lý đọc định nghĩa ứng dụng (trang, chức năng, vai trò, quy
              trình) để trả lời câu hỏi về cách dùng ứng dụng. Chỉ người có vai
              trò được chọn mới nhận được câu trả lời từ nguồn này.
            </p>
            {loadingRoles ? (
              <p style={{ margin: 0, fontSize: 13, color: "var(--ws-muted)" }}>
                Đang tải vai trò...
              </p>
            ) : roles.length === 0 ? (
              <p
                style={{ margin: 0, fontSize: 13, color: "var(--ws-muted)" }}
                data-testid="ai-sources-no-roles"
              >
                Ứng dụng chưa có vai trò nghiệp vụ nào. Thêm vai trò ở thẻ Vai
                trò rồi xuất bản lại.
              </p>
            ) : (
              <>
                <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                  Vai trò được đọc nguồn
                </div>
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: 8,
                    marginBottom: 12,
                  }}
                >
                  {roles.map((r) => (
                    <label
                      key={r.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                        padding: "4px 10px",
                        borderRadius: 999,
                        border: selectedRoleIds.includes(r.id)
                          ? "1px solid var(--ws-accent)"
                          : "1px solid var(--ws-border)",
                        fontSize: 13,
                        cursor: "pointer",
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={selectedRoleIds.includes(r.id)}
                        onChange={() => toggleRole(r.id)}
                        data-testid={`ai-reader-role-${r.code}`}
                      />
                      {roleLabel(r)}
                    </label>
                  ))}
                </div>
                <button
                  type="button"
                  className="button primary"
                  onClick={() => void handleAdd()}
                  disabled={isSubmitting || selectedRoleIds.length === 0}
                  data-testid="btn-add-published-config-source"
                >
                  {isSubmitting
                    ? "Đang thêm..."
                    : "Dùng cấu hình này làm nguồn"}
                </button>
              </>
            )}
          </section>
          </>
        )}

        {added.length > 0 && (
          <section data-testid="ai-sources-added">
            <strong style={{ fontSize: 14 }}>
              Nguồn AI đã cấu hình
            </strong>
            <p
              style={{
                margin: "4px 0 8px",
                fontSize: 12,
                color: "var(--ws-muted)",
              }}
            >
              {loadingSources
                ? "Đang tải danh sách nguồn từ máy chủ..."
                : "Danh sách được đồng bộ từ máy chủ và áp dụng theo quyền hiện tại."}
            </p>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Nguồn</th>
                  <th>Vai trò được đọc</th>
                  <th>Trạng thái</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {added.map((a, idx) => (
                  <tr key={a.sourceId} data-testid={`ai-source-row-${idx}`}>
                    <td>
                      {a.kind === "file" ? "Tệp nguồn" : "Cấu hình đã xuất bản"}
                      {a.version ? ` v${a.version}` : ""}
                    </td>
                    <td style={{ fontSize: 13 }}>
                      {a.roleNames.join(", ") || "—"}
                    </td>
                    <td>
                      <span
                        className="status"
                        style={{
                          color:
                            a.status === "revoked" || a.jobStatus === "failed"
                              ? "var(--ws-muted)"
                              : a.status === "active" ||
                                  a.jobStatus === "succeeded"
                                ? "var(--ws-success)"
                                : "var(--ws-accent)",
                        }}
                      >
                        {a.status === "revoked"
                          ? "Đã thu hồi"
                          : a.jobStatus === "failed"
                            ? "Lập chỉ mục lỗi"
                            : a.status === "active" ||
                                a.jobStatus === "succeeded"
                              ? "Sẵn sàng"
                              : "Đang lập chỉ mục"}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="button secondary"
                        style={{
                          padding: "4px 10px",
                          height: "auto",
                          fontSize: 12,
                          marginRight: 6,
                        }}
                        onClick={() => void handleDetail(a.sourceId)}
                        disabled={loadingDetail}
                        data-testid={`btn-detail-ai-source-${idx}`}
                      >
                        {loadingDetail ? "Đang tải..." : "Chi tiết"}
                      </button>
                      {a.status !== "revoked" && (
                        <button
                          type="button"
                          className="button secondary"
                          style={{
                            padding: "4px 10px",
                            height: "auto",
                            fontSize: 12,
                            color: "var(--ws-danger)",
                          }}
                          onClick={() => setPendingRevoke(a)}
                          data-testid={`btn-revoke-ai-source-${idx}`}
                        >
                          Thu hồi
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        {sourceDetail && (
          <section
            data-testid="ai-source-detail"
            style={{
              padding: 14,
              borderRadius: 10,
              border: "1px solid var(--ws-border)",
              background: "var(--ws-bg-surface-2)",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 12,
              }}
            >
              <strong style={{ fontSize: 14 }}>Chi tiết nguồn AI</strong>
              <button
                type="button"
                className="button secondary"
                onClick={() => setSourceDetail(null)}
                style={{ padding: "4px 10px", height: "auto", fontSize: 12 }}
              >
                Đóng
              </button>
            </div>
            <dl
              style={{
                display: "grid",
                gridTemplateColumns: "max-content 1fr",
                gap: "6px 16px",
                margin: "12px 0",
                fontSize: 13,
              }}
            >
              <dt>Loại</dt>
              <dd style={{ margin: 0 }}>
                {sourceDetail.kind === "file"
                  ? "Tệp nguồn"
                  : "Cấu hình đã xuất bản"}
              </dd>
              <dt>Phiên bản</dt>
              <dd style={{ margin: 0 }}>v{sourceDetail.version}</dd>
              <dt>Trạng thái</dt>
              <dd style={{ margin: 0 }}>{sourceDetail.status}</dd>
              <dt>Số chunk</dt>
              <dd style={{ margin: 0 }}>{sourceDetail.chunkCount}</dd>
              <dt>Content hash</dt>
              <dd style={{ margin: 0, wordBreak: "break-all" }}>
                {sourceDetail.contentHash}
              </dd>
            </dl>
            {sourceDetail.status === "revoked" ? (
              <p style={{ margin: 0, color: "var(--ws-muted)", fontSize: 13 }}>
                Nguồn đã thu hồi nên không hiển thị nội dung chunk.
              </p>
            ) : sourceDetail.chunks.length === 0 ? (
              <p style={{ margin: 0, color: "var(--ws-muted)", fontSize: 13 }}>
                Chưa có chunk được lập chỉ mục.
              </p>
            ) : (
              <div style={{ display: "grid", gap: 8 }}>
                {sourceDetail.chunks.map((chunk) => (
                  <article
                    key={chunk.id}
                    style={{
                      padding: 10,
                      border: "1px solid var(--ws-border)",
                      borderRadius: 8,
                      background: "var(--ws-bg-surface)",
                    }}
                  >
                    <div style={{ fontSize: 12, color: "var(--ws-muted)" }}>
                      Chunk {chunk.ordinal + 1} · {chunk.contentHash}
                    </div>
                    <p style={{ margin: "6px 0 0", whiteSpace: "pre-wrap" }}>
                      {chunk.preview}
                    </p>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}
      </div>

      <ConfirmDialog
        isOpen={Boolean(pendingRevoke)}
        onClose={() => {
          if (!isRevoking) setPendingRevoke(null);
        }}
        title="Thu hồi nguồn AI"
        description="Trợ lý sẽ không dùng nguồn này để trả lời nữa, kể cả câu hỏi đang xử lý."
      >
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button
            type="button"
            className="button secondary"
            onClick={() => setPendingRevoke(null)}
            disabled={isRevoking}
          >
            Hủy
          </button>
          <button
            type="button"
            className="button danger"
            onClick={() => void handleRevoke()}
            disabled={isRevoking}
            data-testid="btn-confirm-revoke-ai-source"
          >
            {isRevoking ? "Đang thu hồi..." : "Thu hồi"}
          </button>
        </div>
      </ConfirmDialog>
    </div>
  );
}
