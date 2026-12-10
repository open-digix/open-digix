/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { connection } from "next/server";
import { redirect } from "next/navigation";

export default async function ReportsPage() {
  await connection();
  redirect("/apps");
}
