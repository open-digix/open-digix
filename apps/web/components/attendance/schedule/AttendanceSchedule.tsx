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

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import styles from "./LichCa.module.css";
import ScheduleBatchForm from "./ScheduleBatchForm";
import ScheduleDayView from "./ScheduleDayView";
import ScheduleGrid from "./ScheduleGrid";
import ScheduleList from "./ScheduleList";
import ShiftDetailPanel from "./ShiftDetailPanel";
import {
  listSchedule,
  listScheduleTeams,
  listShiftTemplates,
} from "@/lib/attendance/schedule/actions";
import {
  SCHEDULE_VIEWS,
  SCHEDULE_VIEW_LABELS,
  addDays,
  buildGrid,
  daysBetween,
  employeeKey,
  parseScheduleUrl,
  serializeScheduleUrl,
  visibleRange,
  type ScheduleUrlState,
} from "@/lib/attendance/schedule/model";
import type {
  DailyShift,
  ScheduleListResult,
  ScheduleTeam,
  ShiftTemplate,
} from "@/lib/attendance/schedule/types";

export interface AttendanceScheduleProps {
  appId: string;
  today: string;
  canPlan: boolean;
  canChange: boolean;
}

/**
 * Lịch ca của đội: tháng / tuần / ngày / danh sách dùng chung URL và bộ lọc.
 * Chỉ tải khoảng đang nhìn thấy; dữ liệu cũ bị xóa khi đổi app hoặc mất quyền.
 */
export default function AttendanceSchedule({
  appId,
  today,
  canPlan,
  canChange,
}: AttendanceScheduleProps) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const state = useMemo(
    () =>
      parseScheduleUrl(new URLSearchParams(params?.toString() ?? ""), today),
    [params, today],
  );
  const range = visibleRange(state.view, state.month, state.date);
  const [loaded, setLoaded] = useState<{
    key: string;
    data: ScheduleListResult | null;
    error: string | null;
  } | null>(null);
  const [templates, setTemplates] = useState<ShiftTemplate[]>([]);
  const [teamOptions, setTeamOptions] = useState<{
    appId: string;
    items: ScheduleTeam[];
  } | null>(null);
  const [teamSelection, setTeamSelection] = useState<{
    appId: string;
    id: string;
  } | null>(null);
  const teams = teamOptions?.appId === appId ? teamOptions.items : [];
  const teamId = teamSelection?.appId === appId ? teamSelection.id : "";
  const [open, setOpen] = useState<{
    shift: DailyShift;
    trigger: HTMLElement;
  } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const lastTrigger = useRef<HTMLElement | null>(null);
  const requestKey = `${appId}|${range.fromDate}|${range.toDate}|${teamId}|${reloadKey}`;
  // Chỉ dùng kết quả của đúng khoảng đang xem; đổi khoảng thì coi như đang tải.
  const current = loaded?.key === requestKey ? loaded : null;
  const data = current?.data ?? null;
  const error = current?.error ?? null;
  const loading = !current;

  const navigate = useCallback(
    (next: Partial<ScheduleUrlState>) => {
      const query = serializeScheduleUrl({ ...state, ...next });
      router.replace(`${pathname}?${query}`, { scroll: false });
    },
    [pathname, router, state],
  );

  useEffect(() => {
    let active = true;
    void listSchedule(
      appId,
      range.fromDate,
      range.toDate,
      teamId || undefined,
    ).then((result) => {
      if (!active) return;
      // Mất quyền / đổi app: không giữ dữ liệu cũ trên màn hình.
      setLoaded(
        result.ok
          ? { key: requestKey, data: result.data, error: null }
          : { key: requestKey, data: null, error: result.message },
      );
    });
    return () => {
      active = false;
    };
  }, [appId, range.fromDate, range.toDate, teamId, requestKey]);

  useEffect(() => {
    let active = true;
    void listScheduleTeams(appId).then((result) => {
      if (active)
        setTeamOptions({ appId, items: result.ok ? result.data : [] });
    });
    return () => {
      active = false;
    };
  }, [appId]);

  // Mẫu ca dùng cho form phân lịch và để hiện tên mẫu trong chi tiết ca.
  useEffect(() => {
    let active = true;
    void listShiftTemplates(appId).then((result) => {
      if (active && result.ok) setTemplates(result.data);
    });
    return () => {
      active = false;
    };
  }, [appId]);

  const days = daysBetween(range.fromDate, range.toDate);
  const rows = data
    ? buildGrid(data.employees, data.items, days, data.dayMarks)
    : [];

  function step(direction: -1 | 1) {
    if (state.view === "tuan")
      navigate({ date: addDays(state.date, 7 * direction) });
    else if (state.view === "ngay")
      navigate({ date: addDays(state.date, direction) });
    else {
      const [y, m] = state.month.split("-").map(Number);
      navigate({
        month: new Date(Date.UTC(y, m - 1 + direction, 1))
          .toISOString()
          .slice(0, 7),
        page: 1,
      });
    }
  }

  function openShift(shift: DailyShift, trigger: HTMLElement) {
    lastTrigger.current = trigger;
    setOpen({ shift, trigger });
  }

  function closePanel() {
    setOpen(null);
    lastTrigger.current?.focus();
  }

  return (
    <section className={styles.page} aria-labelledby="lich-ca-title">
      <header className="page-header">
        <div>
          <div className="eyebrow">NHÂN SỰ · CHẤM CÔNG</div>
          <h1 id="lich-ca-title">Lịch ca</h1>
          <p>Phân lịch theo mẫu ca và xem ca của từng nhân viên theo ngày.</p>
        </div>
      </header>

      {canPlan && (
        <ScheduleBatchForm
          appId={appId}
          templates={templates}
          employees={data?.employees ?? []}
          defaultMonthStart={range.fromDate}
          onApplied={() => setReloadKey((value) => value + 1)}
          teamId={teamId || undefined}
        />
      )}

      <div className={styles.toolbar}>
        <label>
          Nhóm/đơn vị được giao
          <select
            value={teamId}
            onChange={(event) =>
              setTeamSelection({ appId, id: event.target.value })
            }
          >
            <option value="">Tất cả nhóm được giao</option>
            {teams.map((team) => (
              <option
                key={`${team.sourceAppId}:${team.teamId}`}
                value={team.teamId}
              >
                {team.teamId}
              </option>
            ))}
          </select>
        </label>
        <nav className={styles.viewSwitch} aria-label="Kiểu xem">
          {SCHEDULE_VIEWS.map((view) => (
            <Link
              key={view}
              href={`${pathname}?${serializeScheduleUrl({ ...state, view, page: 1 })}`}
              aria-current={state.view === view ? "page" : undefined}
              scroll={false}
            >
              {SCHEDULE_VIEW_LABELS[view]}
            </Link>
          ))}
        </nav>
        <button
          type="button"
          className="button secondary"
          onClick={() => step(-1)}
        >
          ← Trước
        </button>
        <span aria-live="polite">
          {range.fromDate === range.toDate
            ? range.fromDate
            : `${range.fromDate} → ${range.toDate}`}
        </span>
        <button
          type="button"
          className="button secondary"
          onClick={() => step(1)}
        >
          Sau →
        </button>
        <button
          type="button"
          className="button secondary"
          disabled={loading}
          onClick={() => setReloadKey((value) => value + 1)}
        >
          Tải lại
        </button>
      </div>
      <p className={styles.hint}>
        Ca qua đêm thuộc ngày bắt đầu và ghi “+1 ngày”. Bấm vào ô (hoặc dùng
        phím mũi tên rồi Enter) để xem chi tiết.
      </p>

      {error && (
        <p role="alert" className={`${styles.notice} ${styles.error}`}>
          {error}
        </p>
      )}
      {loading && !data && <p className={styles.hint}>Đang tải lịch ca…</p>}

      {data && (state.view === "thang" || state.view === "tuan") && (
        <ScheduleGrid
          rows={rows}
          days={days}
          caption={`Lịch ca ${range.fromDate} đến ${range.toDate}`}
          onOpen={openShift}
        />
      )}
      {data && state.view === "ngay" && (
        <ScheduleDayView rows={rows} day={state.date} onOpen={openShift} />
      )}
      {data && state.view === "danh-sach" && (
        <ScheduleList
          shifts={data.items}
          employees={data.employees}
          filter={{ q: state.q, status: state.status, page: state.page }}
          onFilterChange={(next) => navigate(next)}
          onOpen={openShift}
        />
      )}
      {open && (
        <ShiftDetailPanel
          appId={appId}
          shiftId={open.shift.id}
          employee={
            data?.employees.find(
              (item) =>
                employeeKey(item.employeeRef) ===
                employeeKey(open.shift.employeeRef),
            ) ?? null
          }
          templateName={
            templates.find((item) => item.id === open.shift.templateId)?.name ??
            null
          }
          canChange={canChange}
          onClose={closePanel}
          onChanged={() => setReloadKey((value) => value + 1)}
        />
      )}
    </section>
  );
}
