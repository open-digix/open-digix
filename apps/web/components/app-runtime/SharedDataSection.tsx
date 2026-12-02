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

import React, { useCallback, useEffect, useState } from "react";
import {
  listIncomingSharesAction,
  readSharedMaterialAction,
  updateSharedNoteAction,
} from "../../lib/app-sharing/actions";
import type {
  IncomingAppShare,
  SharedMaterialRecord,
} from "../../lib/app-sharing/types";
import ConfirmDialog from "../common/ConfirmDialog";

export interface SharedDataSectionProps {
  targetAppId: string;
}

interface LoadedShareGroup {
  incoming: IncomingAppShare;
  canWriteNote: boolean;
  records: SharedMaterialRecord[];
  revokedCount: number;
}

export default function SharedDataSection({
  targetAppId,
}: SharedDataSectionProps) {
  const [loading, setLoading] = useState(true);
  const [isMock, setIsMock] = useState(false);
  const [groups, setGroups] = useState<LoadedShareGroup[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [revokedNotice, setRevokedNotice] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Modal sửa ghi chú (khóa phiên bản expectedVersion)
  const [editing, setEditing] = useState<{
    shareId: string;
    record: SharedMaterialRecord;
  } | null>(null);
  const [noteDraft, setNoteDraft] = useState("");
  const [isSavingNote, setIsSavingNote] = useState(false);
  const [isRefreshingNote, setIsRefreshingNote] = useState(false);
  const [noteConflict, setNoteConflict] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);

  const fetchSharedData = useCallback(async () => {
    const listRes = await listIncomingSharesAction(targetAppId);
    if (!listRes.ok || !listRes.result) {
      return {
        error: listRes.error || "Không thể tải danh sách dữ liệu được chia sẻ.",
        isMock: false,
        groups: [] as LoadedShareGroup[],
      };
    }

    const { result } = listRes;
    const loadedGroups: LoadedShareGroup[] = [];

    for (const incoming of result.items) {
      const canWriteNote =
        incoming.allowedActions.includes("write") &&
        incoming.writeActions.includes("update_note");

      // Dùng ngay recordSummaries trả về từ /incoming-shares (không gọi N lần đọc từng bản ghi)
      const records: SharedMaterialRecord[] = incoming.recordSummaries.map(
        (summary) => ({
          id: summary.id,
          sku: summary.sku,
          name: summary.name,
          unit: summary.unit,
          note: summary.note ?? null,
          version: summary.version,
        }),
      );

      if (records.length > 0) {
        loadedGroups.push({
          incoming,
          canWriteNote,
          records,
          revokedCount: 0,
        });
      }
    }

    return {
      error: null as string | null,
      isMock: result.isMock,
      groups: loadedGroups,
    };
  }, [targetAppId]);

  const loadSharedData = useCallback(async () => {
    setLoading(true);
    setError(null);
    setRevokedNotice(null);
    try {
      const res = await fetchSharedData();
      setIsMock(res.isMock);
      setError(res.error);
      setGroups(res.groups);
    } catch {
      setError("Không thể kết nối máy chủ để tải dữ liệu được chia sẻ.");
      setGroups([]);
    } finally {
      setLoading(false);
    }
  }, [fetchSharedData]);

  useEffect(() => {
    let active = true;
    fetchSharedData()
      .then((res) => {
        if (!active) return;
        setIsMock(res.isMock);
        setError(res.error);
        setGroups(res.groups);
      })
      .catch(() => {
        if (!active) return;
        setError("Không thể kết nối máy chủ để tải dữ liệu được chia sẻ.");
        setGroups([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchSharedData]);

  const removeRecordFromGroups = (shareId: string, recordId: string) => {
    setGroups((prev) =>
      prev
        .map((g) =>
          g.incoming.shareId === shareId
            ? {
                ...g,
                records: g.records.filter((r) => r.id !== recordId),
              }
            : g,
        )
        .filter((g) => g.records.length > 0),
    );
  };

  const openNoteEditor = (shareId: string, record: SharedMaterialRecord) => {
    setEditing({ shareId, record });
    setNoteDraft(record.note || "");
    setNoteConflict(false);
    setNoteError(null);
    setSuccessMsg(null);
  };

  const handleRefreshEditingRecord = async () => {
    if (!editing || isRefreshingNote) return;
    setIsRefreshingNote(true);
    setNoteError(null);
    try {
      const res = await readSharedMaterialAction(
        targetAppId,
        editing.shareId,
        editing.record.id,
      );
      if (!res.ok || !res.material) {
        if (res.status === 404 || res.code === "SHARED_RESOURCE_NOT_FOUND") {
          const { shareId, record } = editing;
          setEditing(null);
          removeRecordFromGroups(shareId, record.id);
          setRevokedNotice("Dữ liệu không còn được chia sẻ");
          return;
        }
        setNoteError(res.error || "Không thể tải lại bản ghi mới nhất.");
        return;
      }
      const fresh = res.material;
      setEditing({ shareId: editing.shareId, record: fresh });
      setNoteDraft(fresh.note || "");
      setNoteConflict(false);
      setGroups((prev) =>
        prev.map((g) =>
          g.incoming.shareId === editing.shareId
            ? {
                ...g,
                records: g.records.map((r) => (r.id === fresh.id ? fresh : r)),
              }
            : g,
        ),
      );
    } catch {
      setNoteError("Không thể kết nối máy chủ để tải lại bản ghi.");
    } finally {
      setIsRefreshingNote(false);
    }
  };

  const handleSaveNote = async () => {
    if (!editing || isSavingNote) return;
    setIsSavingNote(true);
    setNoteConflict(false);
    setNoteError(null);

    try {
      const res = await updateSharedNoteAction(
        targetAppId,
        editing.shareId,
        editing.record.id,
        {
          note: noteDraft,
          expectedVersion: editing.record.version,
        },
      );

      if (!res.ok) {
        if (res.status === 409) {
          setNoteConflict(true);
          setNoteError(
            "Ghi chú đã bị sửa ở nơi khác. Vui lòng tải lại để xem nội dung mới nhất.",
          );
          return;
        }
        if (res.status === 404 || res.code === "SHARED_RESOURCE_NOT_FOUND") {
          // Ẩn ngay bản ghi không còn được chia sẻ, không hiển thị dữ liệu cũ
          const removedId = editing.record.id;
          const removedShareId = editing.shareId;
          setEditing(null);
          removeRecordFromGroups(removedShareId, removedId);
          setRevokedNotice("Dữ liệu không còn được chia sẻ");
          return;
        }
        setNoteError(res.error || "Không thể cập nhật ghi chú.");
        return;
      }

      if (res.material) {
        const updatedRecord = res.material;
        const shareId = editing.shareId;
        setGroups((prev) =>
          prev.map((g) =>
            g.incoming.shareId === shareId
              ? {
                  ...g,
                  records: g.records.map((r) =>
                    r.id === updatedRecord.id ? updatedRecord : r,
                  ),
                }
              : g,
          ),
        );
      }
      setEditing(null);
      setSuccessMsg("Đã cập nhật ghi chú vật tư được chia sẻ.");
    } catch {
      setNoteError("Không thể kết nối máy chủ để cập nhật ghi chú.");
    } finally {
      setIsSavingNote(false);
    }
  };

  return (
    <div
      data-testid="shared-data-section"
      style={{ display: "flex", flexDirection: "column", gap: 16 }}
    >
      {/* Header */}
      <div
        className="panel"
        style={{
          padding: 16,
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
        }}
      >
        <div>
          <h3 style={{ margin: "0 0 4px", fontSize: 16 }}>
            Dữ liệu được chia sẻ
          </h3>
          <p style={{ margin: 0, fontSize: 13, color: "var(--ws-muted)" }}>
            Danh sách vật tư được chia sẻ từ các ứng dụng khác trong doanh nghiệp.
            {isMock ? " (Dữ liệu MẪU THỬ)" : ""}
          </p>
        </div>
        <button
          type="button"
          className="button secondary"
          onClick={() => void loadSharedData()}
          disabled={loading}
          data-testid="btn-reload-shared-data"
        >
          {loading ? "Đang tải..." : "Tải lại"}
        </button>
      </div>

      {/* Thông báo dữ liệu không còn được chia sẻ (404) */}
      {revokedNotice && (
        <div
          className="info-banner"
          role="status"
          style={{ borderColor: "var(--ws-warning)" }}
          data-testid="shared-data-revoked-notice"
        >
          {revokedNotice}
        </div>
      )}

      {/* Thành công / Lỗi */}
      {successMsg && (
        <div
          className="info-banner"
          role="status"
          style={{ borderColor: "var(--ws-success)" }}
          data-testid="shared-note-success"
        >
          <span style={{ color: "var(--ws-success)" }}>{successMsg}</span>
        </div>
      )}
      {error && (
        <div
          className="info-banner"
          role="alert"
          style={{ borderColor: "var(--ws-danger)" }}
          data-testid="shared-data-error"
        >
          <span style={{ color: "var(--ws-danger)" }}>{error}</span>
        </div>
      )}

      {/* Nội dung nhóm theo ứng dụng nguồn */}
      {loading ? (
        <div className="panel" style={{ padding: 24, textAlign: "center" }}>
          <p style={{ margin: 0, fontSize: 13, color: "var(--ws-muted)" }}>
            Đang tải dữ liệu được chia sẻ...
          </p>
        </div>
      ) : groups.length === 0 ? (
        <div
          className="panel"
          style={{ padding: 32, textAlign: "center" }}
          data-testid="shared-data-empty"
        >
          <p style={{ margin: 0, fontSize: 14, color: "var(--ws-muted)" }}>
            Hiện không có dữ liệu nào được chia sẻ tới ứng dụng này.
          </p>
        </div>
      ) : (
        groups.map((group) => {
          const { incoming, canWriteNote, records } = group;
          const permLabel = canWriteNote ? "Có thể sửa ghi chú" : "Chỉ xem";

          return (
            <section
              key={incoming.shareId}
              className="panel"
              style={{ padding: 18 }}
              data-testid={`shared-group-${incoming.shareId}`}
            >
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  marginBottom: 12,
                }}
              >
                <h4 style={{ margin: 0, fontSize: 15 }}>
                  Vật tư được chia sẻ từ {incoming.sourceApplicationName}
                </h4>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <span
                    className="badge"
                    style={{ fontSize: 11 }}
                    data-testid="shared-source-badge"
                  >
                    Chia sẻ từ {incoming.sourceApplicationName} · {permLabel}
                  </span>
                  {isMock && (
                    <span className="badge" style={{ fontSize: 11 }}>
                      MẪU THỬ
                    </span>
                  )}
                </div>
              </div>

              <div style={{ overflowX: "auto" }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Mã SKU</th>
                      <th>Tên vật tư</th>
                      <th>Đơn vị</th>
                      <th>Ghi chú</th>
                      {canWriteNote && <th>Thao tác</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {records.map((rec) => (
                      <tr key={rec.id} data-testid={`shared-material-row-${rec.sku}`}>
                        <td>
                          <strong>{rec.sku}</strong>
                        </td>
                        <td>{rec.name}</td>
                        <td>{rec.unit}</td>
                        <td data-testid={`shared-material-note-${rec.sku}`}>
                          {rec.note || "—"}
                        </td>
                        {canWriteNote && (
                          <td>
                            <button
                              type="button"
                              className="button secondary"
                              style={{ padding: "4px 10px", height: "auto", fontSize: 12 }}
                              onClick={() => openNoteEditor(incoming.shareId, rec)}
                              data-testid={`btn-edit-shared-note-${rec.sku}`}
                            >
                              Sửa ghi chú
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          );
        })
      )}

      {/* Hộp thoại sửa ghi chú vật tư được chia sẻ */}
      <ConfirmDialog
        isOpen={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={
          editing ? `Sửa ghi chú vật tư ${editing.record.sku}` : "Sửa ghi chú"
        }
        description={editing ? editing.record.name : undefined}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {noteError && (
            <div
              className="info-banner"
              role="alert"
              style={{
                borderColor: noteConflict ? "var(--ws-warning)" : "var(--ws-danger)",
                margin: 0,
              }}
              data-testid="shared-note-error"
            >
              <span
                style={{
                  color: noteConflict ? "var(--ws-warning)" : "var(--ws-danger)",
                }}
              >
                {noteError}
              </span>
            </div>
          )}

          <div>
            <label
              htmlFor="shared-note-textarea"
              style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 6 }}
            >
              Ghi chú
            </label>
            <textarea
              id="shared-note-textarea"
              className="input"
              rows={3}
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              style={{ width: "100%", resize: "vertical" }}
              data-testid="textarea-shared-note"
            />
          </div>

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            {noteConflict && (
              <button
                type="button"
                className="button secondary"
                onClick={() => void handleRefreshEditingRecord()}
                disabled={isRefreshingNote}
                data-testid="btn-reload-after-note-conflict"
              >
                {isRefreshingNote ? "Đang tải lại..." : "Tải lại phiên bản mới"}
              </button>
            )}
            <button
              type="button"
              className="button secondary"
              onClick={() => setEditing(null)}
            >
              Hủy
            </button>
            <button
              type="button"
              className="button primary"
              onClick={() => void handleSaveNote()}
              disabled={isSavingNote}
              data-testid="btn-save-shared-note"
            >
              {isSavingNote ? "Đang lưu..." : "Lưu ghi chú"}
            </button>
          </div>
        </div>
      </ConfirmDialog>
    </div>
  );
}
