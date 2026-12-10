/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { redirect } from "next/navigation";

export default async function HrOverview({
  params,
}: {
  params: Promise<{ appId: string }>;
  searchParams?: Promise<{ period?: string }>;
}) {
  const { appId } = await params;
  redirect(`/app/${appId}/tong-quan`);
}
