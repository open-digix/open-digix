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
import ScheduleDayView from "./ScheduleDayView";
import ScheduleGrid from "./ScheduleGrid";
import ScheduleList from "./ScheduleList";
import ScheduleSkeleton from "./ScheduleSkeleton";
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
  canChange: boolean;
}

function displayDate(value: string): string {
  const [year, month, day] = value.split("-");
  return `${day}/${month}/${year}`;
}

/**
 * Lịch ca của đội: tháng / tuần / ngày / danh sách dùng chung URL và bộ lọc.
 * Chỉ tải khoảng đang nhìn thấy; dữ liệu cũ bị xóa khi đổi app hoặc mất quyền.
 */
export default function AttendanceSchedule({
  appId,
  today,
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
  const periodLabel =
    state.view === "thang" || state.view === "danh-sach"
      ? `Tháng ${Number(state.month.slice(5))}/${state.month.slice(0, 4)}`
      : state.view === "tuan"
        ? `${displayDate(range.fromDate)} – ${displayDate(range.toDate)}`
        : displayDate(range.fromDate);
  const [loaded, setLoaded] = useState<{
    key: string;
    data: ScheduleListResult | null;
    error: string | null;
  } | null>(null);
  const [templates, setTemplates] = useState<ShiftTemplate[]>([]);
  const [teamOptions, setTeamOptions] = useState<{
    appId: string;
    items: ScheduleTeam[];
    allTeams: boolean;
    error: string | null;
  } | null>(null);
  const [teamSelection, setTeamSelection] = useState<{
    appId: string;
    id: string;
  } | null>(null);
  const teams = teamOptions?.appId === appId ? teamOptions.items : [];
  const allTeams = teamOptions?.appId === appId && teamOptions.allTeams;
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
        setTeamOptions({
          appId,
          items: result.ok ? result.data.items : [],
          allTeams: result.ok ? result.data.allTeams : false,
          error: result.ok ? null : result.message,
        });
    });
    return () => {
      active = false;
    };
  }, [appId]);

  // Mẫu ca dùng để hiện tên mẫu trong chi tiết ca.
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
          <p>Xem ca của từng nhân viên theo ngày.</p>
        </div>
      </header>

      <div className={`${styles.toolbar} ${styles.scheduleToolbar}`}>
        <div className={styles.toolbarPrimary}>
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
          <div className={styles.periodNav} role="group" aria-label="Điều hướng lịch">
            <button type="button" className="button secondary" onClick={() => step(-1)}>
              ← Trước
            </button>
            <strong className={styles.periodLabel} aria-live="polite">
              {periodLabel}
            </strong>
            <button type="button" className="button secondary" onClick={() => step(1)}>
              Sau →
            </button>
          </div>
        </div>
        <div className={styles.toolbarActions}>
          {(allTeams || teams.length > 0) && (
            <label className={styles.teamFilter}>
              <span>{allTeams ? "Nhóm/đơn vị" : "Nhóm được giao"}</span>
              <select
                value={teamId}
                onChange={(event) =>
                  setTeamSelection({ appId, id: event.target.value })
                }
              >
                <option value="">{allTeams ? "Tất cả nhóm" : "Tất cả ca được xem"}</option>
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
          )}
          <button
            type="button"
            className="button secondary"
            disabled={loading}
            onClick={() => setReloadKey((value) => value + 1)}
          >
            Tải lại
          </button>
        </div>
      </div>
      <p className={styles.hint}>
        Ca qua đêm hiển thị ở ngày bắt đầu (+1 ngày). Chọn ô để xem chi tiết;
        dùng phím mũi tên và Enter khi thao tác bàn phím.
      </p>
      {teamOptions?.appId === appId && teamOptions.error && (
        <p role="alert" className={`${styles.notice} ${styles.error}`}>
          Không tải được phạm vi nhóm: {teamOptions.error}
        </p>
      )}
      {teamOptions?.appId === appId && !teamOptions.error && !allTeams && teams.length === 0 && data && data.items.length === 0 && (
        <p role="status" className={styles.notice}>
          Chưa có ca được phép xem trong khoảng này. Bạn có thể xem ca của nhân viên
          chọn bạn làm người duyệt hoặc nhóm được quản trị cấp quyền.
        </p>
      )}

      {error && (
        <p role="alert" className={`${styles.notice} ${styles.error}`}>
          {error}
        </p>
      )}
      {loading && !data && <ScheduleSkeleton days={days} view={state.view} />}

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
