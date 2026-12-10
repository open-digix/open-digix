/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

"use client";

import { useCallback, useEffect, useState } from "react";
import {
  decideAttendanceRequest,
  listAttendanceApprovalInbox,
} from "@/lib/attendance/actions";
import type { Request } from "@/lib/attendance/types";
import {
  attendanceEmployeeLabel,
  attendanceRequestTypeLabel,
  attendanceTimeRangeLabel,
} from "@/lib/attendance/display";
import WorkspaceLoadingSkeleton from "../workspace/WorkspaceLoadingSkeleton";

export default function AttendanceTasks({
  appId,
  readOnlyPreview = false,
}: {
  appId?: string;
  readOnlyPreview?: boolean;
}) {
  const [state, setState] = useState<{
    appId: string;
    items: Request[];
    error: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const refresh = useCallback(async () => {
    if (!appId || readOnlyPreview) return;
    const result = await listAttendanceApprovalInbox(appId);
    setState({
      appId,
      items: result.ok ? result.data : [],
      error: result.ok ? "" : result.message,
    });
  }, [appId, readOnlyPreview]);

  useEffect(() => {
    let active = true;
    if (appId && !readOnlyPreview) {
      void listAttendanceApprovalInbox(appId).then((result) => {
        if (!active) return;
        setState({
          appId,
          items: result.ok ? result.data : [],
          error: result.ok ? "" : result.message,
        });
      });
    }
    return () => {
      active = false;
    };
  }, [appId, readOnlyPreview]);

  async function decide(request: Request, action: "approve" | "reject") {
    if (!appId || busy) return;
    setBusy(true);
    const result = await decideAttendanceRequest(
      appId,
      request.id,
      action,
      request.lockVersion,
      action === "reject" ? reasons[request.id] : undefined,
    );
    if (result.ok) {
      await refresh();
    } else {
      setState({ appId, items: [], error: result.message });
    }
    setBusy(false);
  }

  const current = state?.appId === appId ? state : null;
  return (
    <section className="panel" aria-label="Hộp việc duyệt Chấm công">
      <h3>Hộp việc duyệt Chấm công</h3>
      {!appId || readOnlyPreview ? (
        <p>Hộp việc chỉ khả dụng trong ứng dụng đang vận hành.</p>
      ) : !current ? (
        <WorkspaceLoadingSkeleton label="Đang tải việc được giao" fullPage={false} variant="table" rows={2} />
      ) : current.error ? (
        <p role="alert">{current.error}</p>
      ) : current.items.length === 0 ? (
        <p>Không có đơn đang chờ bạn duyệt.</p>
      ) : (
        <ul>
          {current.items.map((request) => (
            <li key={request.id}>
              {attendanceRequestTypeLabel(request.type)} · {attendanceEmployeeLabel(request.employee)} ·{" "}
              {attendanceTimeRangeLabel(request.startsAt, request.endsAt)}
              <button
                type="button"
                disabled={busy}
                onClick={() => void decide(request, "approve")}
              >
                Duyệt đơn
              </button>
              <label>
                Lý do từ chối
                <input
                  value={reasons[request.id] ?? ""}
                  onChange={(event) =>
                    setReasons((previous) => ({
                      ...previous,
                      [request.id]: event.target.value,
                    }))
                  }
                />
              </label>
              <button
                type="button"
                disabled={busy || (reasons[request.id] ?? "").trim().length < 3}
                onClick={() => void decide(request, "reject")}
              >
                Từ chối đơn
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
