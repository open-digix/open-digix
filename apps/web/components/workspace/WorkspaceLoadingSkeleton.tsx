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

import styles from "./WorkspaceLoadingSkeleton.module.css";

interface WorkspaceLoadingSkeletonProps {
  label?: string;
  fullPage?: boolean;
  variant?: "workspace" | "table";
  rows?: number;
}

export default function WorkspaceLoadingSkeleton({
  label = "Đang tải",
  fullPage = true,
  variant = "workspace",
  rows = 5,
}: WorkspaceLoadingSkeletonProps) {
  return (
    <section
      role="status"
      aria-label={label}
      aria-busy="true"
      data-testid="workspace-loading-skeleton"
      className={`${fullPage ? `page ${styles.page}` : styles.section} ${variant === "table" ? styles.tableSection : ""}`}
    >
      <span className={styles.srOnly}>{label}</span>
      <div className={`${styles.skeleton} ${variant === "table" ? styles.tableSkeleton : ""}`} aria-hidden="true">
        <div className={styles.header}>
          <span className={styles.title} />
          <span className={styles.subtitle} />
        </div>
        {variant === "table" ? (
          <div className={styles.table}>
            <div className={styles.tableToolbar}><span /><span /></div>
            <div className={styles.tableHead}>{Array.from({ length: 5 }, (_, i) => <span key={i} />)}</div>
            {Array.from({ length: rows }, (_, row) => <div className={styles.tableRow} key={row}>{Array.from({ length: 5 }, (_, col) => <span key={col} />)}</div>)}
          </div>
        ) : (
          <>
            <div className={styles.toolbar}><span /><span /></div>
            <div className={styles.grid}>
              {Array.from({ length: 3 }, (_, index) => (
                <div className={styles.card} key={index}><span className={styles.cardTitle} /><span /><span /><span /></div>
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
