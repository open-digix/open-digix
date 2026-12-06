import { notFound } from "next/navigation";
import AttendanceWorkspace from "../../../../../components/attendance/AttendanceWorkspace";
import {
  getSelfAttendanceEmployee,
  getAttendancePolicy,
  listAttendanceApprovalInbox,
} from "../../../../../lib/attendance/actions";
import { getRuntimeDetailed } from "../../../../../lib/app-config/client";
import { deriveRuntimeAccessRole } from "../../../../../lib/app-runtime/permissions";

interface AttendancePageProps {
  params: Promise<{ appId: string }>;
}

export default async function AttendancePage({ params }: AttendancePageProps) {
  const attendanceEnabled =
    (process.env.APP_ENV === "development" &&
      process.env.ATTENDANCE_ENABLED === "true") ||
    (process.env.APP_ENV === "integration" &&
      process.env.ATTENDANCE_INTEGRATION_ENABLED === "true") ||
    (process.env.APP_ENV === "production" &&
      process.env.ATTENDANCE_ENABLED === "true");
  if (!attendanceEnabled) notFound();

  const { appId } = await params;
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
