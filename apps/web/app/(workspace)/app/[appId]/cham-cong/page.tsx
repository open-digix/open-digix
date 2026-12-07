import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import AttendanceWorkspace from "../../../../../components/attendance/AttendanceWorkspace";
import {
  getSelfAttendanceEmployee,
  getAttendancePolicy,
  listAttendanceApprovalInbox,
} from "../../../../../lib/attendance/actions";
import { getRuntimeDetailed } from "../../../../../lib/app-config/client";
import { deriveRuntimeAccessRole } from "../../../../../lib/app-runtime/permissions";
import {
  ATTENDANCE_VIEWS,
  type AttendanceView,
} from "../../../../../lib/app-runtime/attendance-pages";

interface AttendancePageProps {
  params: Promise<{ appId: string }>;
  searchParams: Promise<{ view?: string }>;
}

async function AttendancePageContent({
  params,
  searchParams,
}: AttendancePageProps) {
  // This flag is set on the running container, not during the Docker image
  // build. Defer evaluation until the request so PPR cannot cache a 404 shell.
  await connection();
  const { appId } = await params;
  const requestedView = (await searchParams).view;
  const view: AttendanceView | undefined = ATTENDANCE_VIEWS.find(
    (candidate) => candidate === requestedView,
  );
  const attendanceEnabled =
    (process.env.APP_ENV === "development" &&
      process.env.ATTENDANCE_ENABLED === "true") ||
    (process.env.APP_ENV === "integration" &&
      process.env.ATTENDANCE_INTEGRATION_ENABLED === "true") ||
    (process.env.APP_ENV === "production" &&
      process.env.ATTENDANCE_ENABLED === "true");
  if (!attendanceEnabled) notFound();

  const [myEmployee, runtime, inbox, policy] = await Promise.all([
    getSelfAttendanceEmployee(appId),
    getRuntimeDetailed(appId),
    listAttendanceApprovalInbox(appId),
    getAttendancePolicy(appId),
  ]);
  if (
    !runtime.ok ||
    !runtime.app.features.some((feature) => feature.id === "hr.attendance")
  ) {
    notFound();
  }
  // Runtime returns only authorized components, not the caller's app roles.
  // The API inbox permission guard is authoritative for approval controls.
  const permissions = deriveRuntimeAccessRole(runtime.app).permissions;
  return (
    <AttendanceWorkspace
      appId={appId}
      view={view}
      myEmployee={myEmployee ?? undefined}
      // These only expose controls; every operation is still authorized by
      // the API's app-action guards. No Employee identity is accepted from UI.
      canManage={
        permissions.includes("hr.attendance.shifts.create") &&
        permissions.includes("hr.attendance.periods.confirm")
      }
      canApprove={inbox.ok}
      initialApprovalInbox={inbox.ok ? inbox.data : []}
      policy={policy.ok ? policy.data : undefined}
    />
  );
}

export default function AttendancePage({
  params,
  searchParams,
}: AttendancePageProps) {
  return (
    <Suspense
      fallback={
        <div className="page" style={{ padding: 24 }}>
          <div className="panel" style={{ padding: 32, textAlign: "center" }}>
            <p style={{ color: "var(--ws-muted)" }}>
              Đang tải phân hệ Chấm công...
            </p>
          </div>
        </div>
      }
    >
      <AttendancePageContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}
