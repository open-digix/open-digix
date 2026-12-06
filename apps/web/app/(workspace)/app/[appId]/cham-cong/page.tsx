import { notFound } from "next/navigation";
import AttendanceWorkspace from "../../../../../components/attendance/AttendanceWorkspace";
import { getSelfAttendanceEmployee } from "../../../../../lib/attendance/actions";

interface AttendancePageProps {
  params: Promise<{ appId: string }>;
}

export default async function AttendancePage({
  params,
}: AttendancePageProps) {
  if (process.env.ATTENDANCE_INTEGRATION_ENABLED !== "true") notFound();

  const { appId } = await params;
  const myEmployee = await getSelfAttendanceEmployee(appId);
  return (
    <AttendanceWorkspace
      appId={appId}
      myEmployee={myEmployee ?? undefined}
      // These only expose controls; every operation is still authorized by
      // the API's app-action guards. No Employee identity is accepted from UI.
      canManage
      canApprove
    />
  );
}
