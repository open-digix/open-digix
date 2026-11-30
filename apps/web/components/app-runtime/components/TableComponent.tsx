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
import Link from "next/link";
import type { NormalizedComponent, DataSource } from "@/lib/app-runtime/types";

export interface TableComponentProps {
  component: NormalizedComponent;
  dataSource: DataSource;
  onActionCompleted?: () => void;
  appId?: string;
  pageId?: string;
}

export default function TableComponent({
  component,
  dataSource,
  appId,
  pageId,
}: TableComponentProps) {
  const { resource, featureId, label } = component;
  const [items, setItems] = useState<Record<string, unknown>[]>([]);
  const [nextCursor, setNextCursor] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");

  const RESOURCE_TITLES: Record<string, string> = {
    materials: "Danh sách vật tư",
    requests: "Danh sách yêu cầu mua",
    receipts: "Danh sách phiếu nhập kho",
    stock: "Tồn kho vật tư",
    customers: "Danh sách khách hàng",
    opportunities: "Danh sách cơ hội bán hàng",
    deals: "Danh sách cơ hội bán hàng",
    contacts: "Danh sách người liên hệ",
  };
  const displayTitle = label || RESOURCE_TITLES[resource] || `Danh sách ${resource}`;

  const COLUMN_LABELS: Record<string, string> = {
    id: "Mã",
    code: "Mã",
    customer_code: "Mã KH",
    customerCode: "Mã KH",
    customer_id: "Mã KH",
    customerId: "Mã KH",
    title: "Tiêu đề",
    requester: "Người đề xuất",
    date: "Ngày",
    totalEstimated: "Dự toán (VNĐ)",
    name: "Tên",
    unit: "Đơn vị",
    stock: "Tồn kho",
    unitPrice: "Đơn giá (VNĐ)",
    category: "Phân loại",
    industry: "Ngành nghề",
    contactPerson: "Người liên hệ",
    phone: "Số điện thoại",
    email: "Email",
    customerName: "Khách hàng",
    value: "Giá trị (VNĐ)",
    status: "Trạng thái",
    stage: "Giai đoạn",
    lock_version: "Phiên bản",
    probability: "Xác suất (%)",
    description: "Mô tả",
    warehouse: "Kho",
    quantity: "Số lượng",
    reserved: "Đã giữ chỗ",
    createdAt: "Ngày tạo",
    created_at: "Ngày tạo",
    updatedAt: "Ngày cập nhật",
    updated_at: "Ngày cập nhật",
  };

  const renderStatusPill = (val: unknown) => {
    const s = String(val).toLowerCase();
    if (s === "pending") {
      return <span className="app-badge draft">Chờ duyệt</span>;
    }
    if (s === "approved") {
      return <span className="app-badge published">Đã duyệt</span>;
    }
    if (s === "rejected") {
      return (
        <span
          className="app-badge"
          style={{
            background: "var(--ws-bg-danger-soft)",
            color: "var(--ws-danger)",
            border: "1px solid var(--ws-border-danger-soft)",
          }}
        >
          Từ chối
        </span>
      );
    }
    if (s === "active") {
      return <span className="app-badge published">Hoạt động</span>;
    }
    if (s === "lead") {
      return <span className="app-badge draft">Tiềm năng</span>;
    }
    if (s === "new") {
      return <span className="app-badge draft">Mới</span>;
    }
    if (s === "qualified") {
      return <span className="app-badge draft">Đã xác định</span>;
    }
    if (s === "proposal") {
      return <span className="app-badge draft">Đề xuất</span>;
    }
    if (s === "won" || s === "closed_won") {
      return <span className="app-badge published">Thắng</span>;
    }
    if (s === "negotiation") {
      return <span className="app-badge draft">Đàm phán</span>;
    }
    if (s === "qualification") {
      return <span className="app-badge draft">Đánh giá</span>;
    }
    return String(val);
  };

  const formatDate = (val: unknown): string => {
    if (!val) return "—";
    if (typeof val === "string") {
      const match = val.match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (match) {
        return `${match[3]}/${match[2]}/${match[1]}`;
      }
    }
    return String(val);
  };

  useEffect(() => {
    let isMounted = true;
    dataSource
      .list(resource, { limit: 10, featureId })
      .then((res) => {
        if (!isMounted) return;
        setItems(res.items || []);
        setNextCursor(res.nextCursor || undefined);
        setLoadError(null);
      })
      .catch((err: unknown) => {
        if (!isMounted) return;
        const status = (err as { status?: number }).status ?? 500;
        setLoadError(
          status === 403
            ? "Bạn không có quyền truy cập danh sách này."
            : err instanceof Error
            ? err.message
            : "Lỗi tải dữ liệu từ máy chủ."
        );
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [dataSource, resource, featureId]);

  const handleReload = () => {
    setLoading(true);
    setLoadError(null);
    dataSource
      .list(resource, { limit: 10, featureId })
      .then((res) => {
        setItems(res.items || []);
        setNextCursor(res.nextCursor || undefined);
      })
      .catch((err: unknown) => {
        const status = (err as { status?: number }).status ?? 500;
        setLoadError(
          status === 403
            ? "Bạn không có quyền truy cập danh sách này."
            : err instanceof Error
            ? err.message
            : "Lỗi tải dữ liệu từ máy chủ."
        );
      })
      .finally(() => {
        setLoading(false);
      });
  };

  const handleLoadMore = async () => {
    if (!nextCursor || loading) return;
    setLoading(true);
    try {
      const res = await dataSource.list(resource, {
        limit: 10,
        cursor: nextCursor,
        featureId,
      });
      setItems((prev) => [...prev, ...(res.items || [])]);
      setNextCursor(res.nextCursor || undefined);
    } catch (err) {
      console.error("Lỗi tải thêm:", err);
    } finally {
      setLoading(false);
    }
  };

  // Client search filter
  const filteredItems = items.filter((item) => {
    if (!searchTerm) return true;
    const str = JSON.stringify(item).toLowerCase();
    return str.includes(searchTerm.toLowerCase());
  });

  // Determine columns
  const rawKeys = items.length > 0 ? Object.keys(items[0]) : [];
  const hasCode = rawKeys.includes("code") || rawKeys.includes("customer_code");
  const columns = rawKeys
    .filter((k) => {
      if (k === "createdAt" || k === "updatedAt" || k === "created_at" || k === "updated_at") return false;
      if (k === "tenant_id" || k === "application_id" || k === "application_version_id") return false;
      if (hasCode && k === "id") return false;
      return true;
    })
    .slice(0, 5);

  const getRecordDetailUrl = (row: Record<string, unknown>): string | null => {
    const recId = String(row.id || "");
    if (!recId || !appId || !pageId) return null;
    return `/app/${appId}/${pageId}/${recId}`;
  };

  const renderCellContent = (col: string, val: unknown, row: Record<string, unknown>) => {
    if (val === null || val === undefined) return "—";
    if (col === "status" || col === "stage") {
      return renderStatusPill(val);
    }
    if (col === "date" || col === "createdAt" || col === "created_at" || col === "updatedAt" || col === "updated_at") {
      return formatDate(val);
    }
    if (col === "totalEstimated" || col === "unitPrice" || col === "value") {
      return typeof val === "number" ? val.toLocaleString("vi-VN") : String(val);
    }

    const detailUrl = getRecordDetailUrl(row);
    if ((col === "code" || col === "customer_code" || col === "customerCode" || col === "id") && detailUrl) {
      return (
        <Link href={detailUrl} style={{ color: "var(--ws-accent)", fontWeight: 700, whiteSpace: "nowrap" }}>
          {String(val)}
        </Link>
      );
    }

    if (col === "name" && detailUrl) {
      return (
        <Link href={detailUrl} style={{ color: "var(--ws-text)", fontWeight: 600, textDecoration: "none" }}>
          {String(val)}
        </Link>
      );
    }

    if (col === "code" || col === "customer_code" || col === "id") {
      return <strong style={{ color: "var(--ws-accent)", whiteSpace: "nowrap" }}>{String(val)}</strong>;
    }
    if (typeof val === "object") {
      const obj = val as Record<string, unknown>;
      return String(obj.name || obj.title || "—");
    }
    return String(val);
  };

  return (
    <div
      className="panel"
      style={{ padding: 20 }}
      data-testid={`table-${component.id}`}
    >
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 16 }}>
        <div>
          <h4 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>
            {displayTitle}
          </h4>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Tìm kiếm..."
            className="input"
            style={{ padding: "6px 12px", height: "auto", fontSize: 13 }}
          />
          <button
            type="button"
            onClick={handleReload}
            title="Tải lại dữ liệu"
            className="button secondary"
            style={{ padding: "6px 10px", height: "auto" }}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21.5 2v6h-6M2.5 22v-6h6M2 11.5a10 10 0 0 1 18.8-4.3M22 12.5a10 10 0 0 1-18.8 4.3" />
            </svg>
          </button>
        </div>
      </div>

      {/* Error state */}
      {loadError && (
        <div
          role="alert"
          className="info-banner"
          style={{ marginBottom: 16, borderColor: "var(--ws-danger)" }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
            <span style={{ color: "var(--ws-danger)" }}>{loadError}</span>
            <button
              type="button"
              onClick={handleReload}
              className="button secondary"
              style={{ padding: "4px 10px", height: "auto", fontSize: 12 }}
            >
              Thử lại
            </button>
          </div>
        </div>
      )}

      {/* Desktop View (>= 640px) */}
      <div className="table-wrap table-desktop-only">
        <table className="data-table">
          <thead>
            <tr>
              {columns.map((col) => (
                <th key={col}>
                  {COLUMN_LABELS[col] || col}
                </th>
              ))}
              {appId && pageId && <th>Thao tác</th>}
            </tr>
          </thead>
          <tbody>
            {loading && items.length === 0 ? (
              // Skeleton Rows
              [1, 2, 3].map((n) => (
                <tr key={n}>
                  {columns.map((col) => (
                    <td key={col}>
                      <div className="skeleton" style={{ height: 16, width: "80%", borderRadius: 4 }} />
                    </td>
                  ))}
                  {appId && pageId && (
                    <td>
                      <div className="skeleton" style={{ height: 16, width: 60, borderRadius: 4 }} />
                    </td>
                  )}
                </tr>
              ))
            ) : filteredItems.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length + (appId && pageId ? 1 : 0)}
                  style={{ textAlign: "center", padding: "32px 16px", color: "var(--ws-muted)" }}
                >
                  {loadError
                    ? "Không thể tải danh sách bản ghi."
                    : "Chưa có bản ghi nào. Bạn có thể tạo bản ghi mới từ biểu mẫu."}
                </td>
              </tr>
            ) : (
              filteredItems.map((row, idx) => {
                const detailUrl = getRecordDetailUrl(row);
                return (
                  <tr key={String(row.id || idx)}>
                    {columns.map((col) => (
                      <td key={col}>
                        {renderCellContent(col, row[col], row)}
                      </td>
                    ))}
                    {appId && pageId && (
                      <td>
                        {detailUrl ? (
                          <Link
                            href={detailUrl}
                            className="button secondary"
                            style={{ padding: "3px 8px", fontSize: 12, height: "auto" }}
                          >
                            Chi tiết
                          </Link>
                        ) : (
                          "—"
                        )}
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile Card List (< 640px) */}
      <div className="table-mobile-cards">
        {loading && items.length === 0 ? (
          [1, 2, 3].map((n) => (
            <div key={n} className="mobile-card-item">
              <div className="skeleton" style={{ height: 18, width: "50%", borderRadius: 4 }} />
              <div className="skeleton" style={{ height: 14, width: "80%", borderRadius: 4 }} />
            </div>
          ))
        ) : filteredItems.length === 0 ? (
          <div style={{ textAlign: "center", padding: 24, color: "var(--ws-muted)", fontSize: 13 }}>
            Chưa có bản ghi nào.
          </div>
        ) : (
          filteredItems.map((row, idx) => {
            const detailUrl = getRecordDetailUrl(row);
            const code = String(row.customer_code || row.customerCode || row.code || row.id || `Mã #${idx + 1}`);
            const title = String(row.name || row.title || row.customerName || "Bản ghi");
            const statusVal = row.status || row.stage;

            return (
              <div key={String(row.id || idx)} className="mobile-card-item">
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <span className="mobile-card-code">{code}</span>
                  {statusVal ? renderStatusPill(statusVal) : null}
                </div>
                <div style={{ fontSize: 14, fontWeight: 600, color: "var(--ws-text)" }}>
                  {title}
                </div>
                {detailUrl && (
                  <div style={{ marginTop: 6, display: "flex", justifyContent: "flex-end" }}>
                    <Link
                      href={detailUrl}
                      className="button secondary"
                      style={{ padding: "4px 10px", fontSize: 12, height: "auto" }}
                    >
                      Xem chi tiết
                    </Link>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {nextCursor && (
        <div style={{ marginTop: 16, textAlign: "center" }}>
          <button
            type="button"
            onClick={handleLoadMore}
            disabled={loading}
            className="button secondary"
          >
            {loading ? "Đang tải thêm..." : "Tải thêm bản ghi"}
          </button>
        </div>
      )}
    </div>
  );
}
