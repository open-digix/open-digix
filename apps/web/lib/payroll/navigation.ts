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
