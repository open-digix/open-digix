import { Suspense } from "react";
import AttendanceRoute from "../AttendanceRoute";

export default async function AttendanceViewPage({
  params,
  searchParams,
}: {
  params: Promise<{ appId: string; view: string }>;
  searchParams: Promise<{ period?: string }>;
}) {
  const [{ appId, view }, { period }] = await Promise.all([params, searchParams]);
  return (
    <Suspense fallback={<p role="status">Đang tải phân hệ Chấm công...</p>}>
      <AttendanceRoute appId={appId} requestedView={view} initialPeriodId={period} />
    </Suspense>
  );
}
