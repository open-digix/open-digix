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

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { confirmEmployeeImportAction, getEmployeeImportAction, type EmployeeImportPreview, type EmployeeImportRow } from "@/lib/employees/import-actions";
import { notifyEmployeeRecordsChanged } from "@/lib/employees/records-changed";
import styles from "./EmployeeImportReview.module.css";

const fieldNames: Record<string, string> = {
  employeeCode: "Mã nhân viên", fullName: "Họ và tên", workEmail: "Email công việc",
  workPhone: "Số điện thoại", departmentRef: "Phòng ban", positionRef: "Chức vụ",
  employmentStatus: "Trạng thái làm việc", effectiveFrom: "Hiệu lực từ", effectiveTo: "Hiệu lực đến",
};
const statusNames = { valid: "Hợp lệ", duplicate: "Trùng", error: "Lỗi" };
type Filter = "all" | EmployeeImportRow["status"];

function value(row: EmployeeImportRow, field: keyof NonNullable<EmployeeImportRow["normalized"]>, mapping: Record<string, string>): string {
  return row.normalized?.[field] || row.raw[mapping[field]] || "—";
}

export default function EmployeeImportReview({ appId, importId, initialPreview, onClose }: {
  appId: string; importId: string; initialPreview?: EmployeeImportPreview; onClose?: () => void;
}) {
  const [preview, setPreview] = useState<EmployeeImportPreview | null>(initialPreview ?? null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(0);
  const titleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (initialPreview?.id === importId) return;
    let active = true;
    void getEmployeeImportAction(appId, importId).then((result) => {
      if (!active) return;
      if (result.ok) setPreview(result.data);
      else setError(result.error);
    });
    return () => { active = false; };
  }, [appId, importId, initialPreview]);

  useEffect(() => {
    if (!onClose) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    titleRef.current?.focus();
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("keydown", escape);
    return () => { document.body.style.overflow = previousOverflow; document.removeEventListener("keydown", escape); };
  }, [onClose]);

  const filtered = preview?.rows.filter((row) => filter === "all" || row.status === filter) ?? [];
  const pages = Math.max(1, Math.ceil(filtered.length / 50));
  const visible = filtered.slice(page * 50, (page + 1) * 50);
  async function confirm() {
    setBusy(true); setError("");
    const result = await confirmEmployeeImportAction(appId, importId);
    if (result.ok) {
      setPreview(result.data);
      const created = result.data.result?.created ?? 0;
      if (created > 0) {
        notifyEmployeeRecordsChanged({ appId, created });
        setBusy(false);
        onClose?.();
        return;
      }
    } else setError(result.error);
    setBusy(false);
  }

  const content = <section className={styles.panel} role={onClose ? "dialog" : undefined} aria-modal={onClose ? "true" : undefined} aria-labelledby="employee-import-title" data-testid="employee-import-review">
    <header className={styles.header}>
      <div><p className={styles.eyebrow}>QUẢN LÝ NHÂN VIÊN</p><h1 id="employee-import-title" ref={titleRef} tabIndex={-1}>Đối soát dữ liệu nhập</h1><p className={styles.subtitle}>Kiểm tra từng dòng trước khi tạo nhân viên trong ứng dụng.</p></div>
      {onClose ? <button className={styles.close} type="button" onClick={onClose} aria-label="Đóng bản đối soát">×</button> : <Link className={styles.back} href={`/app/${encodeURIComponent(appId)}/nhan-su`}>← Quay lại nhân sự</Link>}
    </header>
    <div className={styles.body}>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {!preview && !error && <p role="status">Đang tải bản đối soát...</p>}
      {preview && <>
        {preview.status === "completed" && preview.result?.created === 0 &&
          <p className={styles.zeroCreated} role="alert">Không có nhân viên nào được tạo. Bỏ qua {preview.result.skipped} dòng, lỗi {preview.result.errors} dòng. Vui lòng kiểm tra các dòng Trùng/Lỗi trong bảng.</p>}
        <div className={styles.summary} aria-label="Tổng quan đối soát">
          <div><strong>{preview.rows.length}</strong><span>Tổng dòng</span></div>
          <div className={styles.valid}><strong>{preview.summary.valid}</strong><span>Hợp lệ</span></div>
          <div className={styles.duplicate}><strong>{preview.summary.duplicate}</strong><span>Trùng</span></div>
          <div className={styles.invalid}><strong>{preview.summary.error}</strong><span>Lỗi</span></div>
        </div>
        <details className={styles.mapping}><summary>Ánh xạ cột ({Object.keys(preview.mapping).length})</summary><div>{Object.entries(preview.mapping).map(([field, column]) => <span key={field}>{column} <b>→</b> {fieldNames[field] ?? field}</span>)}</div></details>
        <div className={styles.toolbar} aria-label="Lọc kết quả đối soát">
          {(["all", "valid", "duplicate", "error"] as const).map((item) => <button key={item} type="button" className={filter === item ? styles.selected : ""} aria-pressed={filter === item} onClick={() => { setFilter(item); setPage(0); }}>{item === "all" ? "Tất cả" : statusNames[item]}</button>)}
          <span>{filtered.length} dòng</span>
        </div>
        <div className={styles.tableScroll}><table className={styles.table}>
          <thead><tr><th>Dòng</th><th>Mã nhân viên</th><th>Họ và tên</th><th>Email</th><th>Phòng ban</th><th>Chức vụ</th><th>Trạng thái</th><th>Đối soát</th></tr></thead>
          <tbody>{visible.map((row) => <tr key={row.rowNumber}>
            <td className={styles.rowNumber}>{row.rowNumber}</td><td>{value(row, "employeeCode", preview.mapping)}</td><td>{value(row, "fullName", preview.mapping)}</td><td>{value(row, "workEmail", preview.mapping)}</td><td>{value(row, "departmentRef", preview.mapping)}</td><td>{value(row, "positionRef", preview.mapping)}</td>
            <td><span className={`${styles.status} ${styles[row.status]}`}>{statusNames[row.status]}</span></td><td className={styles.issues}>{row.issues.join("; ") || "—"}</td>
          </tr>)}</tbody>
        </table>{visible.length === 0 && <p className={styles.empty}>Không có dòng nào trong nhóm này.</p>}</div>
      </>}
    </div>
    {preview && <footer className={styles.footer}>
      <div className={styles.pagination}><button type="button" disabled={page === 0} onClick={() => setPage(page - 1)}>← Trước</button><span>Trang {page + 1}/{pages}</span><button type="button" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Sau →</button></div>
      <div className={styles.actions}>{preview.result && <p role="status">Đã tạo {preview.result.created} · Bỏ qua {preview.result.skipped} · Lỗi {preview.result.errors}</p>}{onClose && preview.status === "completed" && <button type="button" className={styles.secondary} onClick={onClose}>Đóng</button>}{preview.status === "preview" && <button type="button" className={styles.primary} disabled={busy || preview.summary.valid === 0} onClick={() => void confirm()}>{busy ? "Đang tạo..." : `Xác nhận tạo ${preview.summary.valid} nhân viên`}</button>}</div>
    </footer>}
  </section>;

  if (!onClose) return <main className={styles.page}>{content}</main>;
  return createPortal(<div className={styles.backdrop} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>{content}</div>, document.body);
}
