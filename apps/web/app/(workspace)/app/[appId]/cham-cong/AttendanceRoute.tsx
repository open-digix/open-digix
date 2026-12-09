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

import { notFound } from "next/navigation";
import { connection } from "next/server";
import AttendanceWorkspace from "../../../../../components/attendance/AttendanceWorkspace";
import {
  getSelfAttendanceEmployee,
  getAttendancePolicy,
  listAttendanceApprovalInbox,
  listAttendancePeriods,
} from "../../../../../lib/attendance/actions";
import { getRuntimeDetailed } from "../../../../../lib/app-config/client";
import { deriveRuntimeAccessRole } from "../../../../../lib/app-runtime/permissions";
import { getPayrollAccessAction } from "../../../../../lib/payroll/actions";
import { canPayroll } from "../../../../../lib/payroll/access";
import { attendanceUiEnabled } from "../../../../../lib/attendance/availability";
import {
  ATTENDANCE_VIEWS,
  type AttendanceView,
} from "../../../../../lib/app-runtime/attendance-pages";

interface AttendancePageProps {
  appId: string;
  requestedView?: string;
  initialPeriodId?: string;
}

export default async function AttendanceRoute({
  appId,
  requestedView,
  initialPeriodId,
}: AttendancePageProps) {
  // This flag is set on the running container, not during the Docker image
  // build. Defer evaluation until the request so PPR cannot cache a 404 shell.
  await connection();
  const view: AttendanceView | undefined = ATTENDANCE_VIEWS.find(
    (candidate) => candidate === requestedView,
  );
  if (requestedView && !view) notFound();
  if (!attendanceUiEnabled()) notFound();

  const [myEmployee, runtime, initialInbox, policy] = await Promise.all([
    view === "shifts" ? Promise.resolve(null) : getSelfAttendanceEmployee(appId),
    getRuntimeDetailed(appId),
    view === "shifts" ? Promise.resolve(null) : listAttendanceApprovalInbox(appId),
    getAttendancePolicy(appId),
  ]);
  const runtimeAttendance = runtime.ok &&
    runtime.app.features.some((feature) => feature.id === "hr.attendance");
  // A domain-only member still needs the inbox check to establish access.
  const inbox = initialInbox ?? (runtimeAttendance
    ? { ok: false as const, status: 403, message: "" }
    : await listAttendanceApprovalInbox(appId));
  // A member with only inbox or period access may have no generic runtime
  // page. Domain API success proves access to the published attendance app.
  const domainOnlyRuntime = runtime.ok && runtime.app.pages.length === 0 &&
    runtime.app.effectivePermissions?.some((permission) =>
      ["hr.attendance.requests.approve", "hr.attendance.periods.read"].includes(permission));
  const selectedPeriod = initialPeriodId ||
    (runtime.ok === false && runtime.reason === "forbidden") || domainOnlyRuntime
    ? await listAttendancePeriods(appId)
    : null;
  if (!runtimeAttendance &&
      !((runtime.ok === false && runtime.reason === "forbidden" || domainOnlyRuntime) &&
        (inbox.ok || selectedPeriod?.ok))) {
    notFound();
  }
  // Runtime returns only authorized components, not the caller's app roles.
  // The API inbox permission guard is authoritative for approval controls.
  const permissions = runtime.ok
    ? (runtime.app.effectivePermissions ?? deriveRuntimeAccessRole(runtime.app).permissions)
    : [];
  const start = selectedPeriod?.ok
    ? selectedPeriod.data.find((period) => period.id === initialPeriodId)?.startsAt
    : undefined;
  const monthParts = start
    ? new Intl.DateTimeFormat("en-US", {
        timeZone: policy.ok ? policy.data.timeZone : "Asia/Ho_Chi_Minh",
        year: "numeric", month: "2-digit",
      }).formatToParts(new Date(start))
    : [];
  const initialMonth = monthParts.length
    ? `${monthParts.find((part) => part.type === "year")?.value}-${monthParts.find((part) => part.type === "month")?.value}`
    : undefined;
  const payrollAccess = view !== "shifts" && runtime.ok &&
    runtime.app.features.some((feature) => feature.id === "hr.payroll")
    ? await getPayrollAccessAction(appId)
    : null;
  return (
    <AttendanceWorkspace
      key={`${appId}:${view ?? "overview"}:${initialPeriodId ?? ""}`}
      appId={appId}
      view={view}
      initialPeriodId={initialPeriodId}
      initialMonth={initialMonth}
      myEmployee={myEmployee ?? undefined}
      // These only expose controls; every operation is still authorized by
      // the API's app-action guards. No Employee identity is accepted from UI.
      canCreateShift={permissions.includes("hr.attendance.shifts.create")}
      canAssignShift={permissions.includes("hr.attendance.assignments.create")}
      canCreatePeriod={permissions.includes("hr.attendance.periods.create")}
      canReviewPeriod={permissions.includes("hr.attendance.periods.review")}
      canConfirmPeriod={permissions.includes("hr.attendance.periods.confirm")}
      canReconcilePeriod={permissions.includes("hr.attendance.periods.reconcile")}
      canApprove={inbox.ok}
      initialApprovalInbox={inbox.ok ? inbox.data : []}
      approvalInboxError={!inbox.ok && inbox.status !== 403 ? inbox.message : undefined}
      policy={policy.ok ? policy.data : undefined}
      canOpenPayroll={payrollAccess?.ok === true &&
        canPayroll(payrollAccess.data, "periods.read")}
    />
  );
}
