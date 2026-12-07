import { Suspense } from "react";
import { redirect } from "next/navigation";
import AttendanceRoute from "./AttendanceRoute";
import { ATTENDANCE_VIEWS } from "@/lib/app-runtime/attendance-pages";

export default async function AttendancePage({
  params,
  searchParams,
}: {
  params: Promise<{ appId: string }>;
  searchParams: Promise<{ view?: string; period?: string }>;
}) {
  const [{ appId }, { view, period }] = await Promise.all([params, searchParams]);
  if (view && ATTENDANCE_VIEWS.some((candidate) => candidate === view)) {
    redirect(`/app/${appId}/cham-cong/${view}${view === "periods" && period
      ? `?period=${encodeURIComponent(period)}` : ""}`);
  }
  return (
    <Suspense fallback={<p role="status">Đang tải phân hệ Chấm công...</p>}>
      <AttendanceRoute appId={appId} />
    </Suspense>
  );
}
