/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

export default function AppPageSkeleton() {
  return (
    <div
      className="app-runtime-root"
      style={{
        display: "flex",
        flexDirection: "column",
        width: "100%",
        margin: "0 auto",
      }}
      data-testid="app-runtime-skeleton"
    >
      <div className="panel" style={{ padding: "16px 20px", marginBottom: 20 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14 }}>
          <div className="skeleton" style={{ width: 180, height: 24, borderRadius: 4 }} />
          <div className="skeleton" style={{ width: 80, height: 20, borderRadius: 12 }} />
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <div className="skeleton" style={{ width: 100, height: 32, borderRadius: 6 }} />
          <div className="skeleton" style={{ width: 120, height: 32, borderRadius: 6 }} />
          <div className="skeleton" style={{ width: 90, height: 32, borderRadius: 6 }} />
        </div>
      </div>
      <div className="panel" style={{ padding: 20 }}>
        <div className="skeleton" style={{ width: 220, height: 20, marginBottom: 16, borderRadius: 4 }} />
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div className="skeleton" style={{ height: 40, borderRadius: 4 }} />
          <div className="skeleton" style={{ height: 40, borderRadius: 4 }} />
          <div className="skeleton" style={{ height: 40, borderRadius: 4 }} />
          <div className="skeleton" style={{ height: 40, borderRadius: 4 }} />
        </div>
      </div>
    </div>
  );
}
