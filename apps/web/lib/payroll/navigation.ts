export type PayrollTabKey =
  | "periods"
  | "manual_input"
  | "run_detail"
  | "rule_sets"
  | "my_payslips";

export function payrollHref(
  appId: string,
  tab: PayrollTabKey,
  periodId?: string | null,
  runId?: string | null,
): string {
  const query = new URLSearchParams({ tab });
  if (periodId) query.set("period", periodId);
  if (tab === "run_detail" && runId) query.set("run", runId);
  return `/app/${encodeURIComponent(appId)}/tien-luong?${query}`;
}
