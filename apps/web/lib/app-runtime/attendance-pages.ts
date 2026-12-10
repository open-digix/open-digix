/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

/**
 * Attendance has a dedicated workspace at /cham-cong. The generic runtime
 * renderer cannot execute attendance domain forms/actions, so don't expose
 * resource-only attendance pages as if they were working CRUD screens.
 */
export const ATTENDANCE_VIEWS = [
  "shifts",
  "assignments",
  "events",
  "requests",
  "approvals",
  "periods",
] as const;

export type AttendanceView = (typeof ATTENDANCE_VIEWS)[number];

export function attendancePageView(page: {
  components?: ReadonlyArray<{
    featureId?: string;
    type?: string;
    resource?: string;
  }>;
}): AttendanceView | null {
  const components = page.components ?? [];
  if (
    !components.length ||
    !components.every(
      (component) =>
        component.featureId === "hr.attendance" &&
        component.type !== "my_tasks" &&
        component.resource === components[0].resource,
    )
  )
    return null;
  const resource = components[0].resource;
  return ATTENDANCE_VIEWS.find((view) => view === resource) ?? null;
}

export function isDedicatedAttendancePage(
  page: Parameters<typeof attendancePageView>[0],
): boolean {
  return attendancePageView(page) !== null;
}
