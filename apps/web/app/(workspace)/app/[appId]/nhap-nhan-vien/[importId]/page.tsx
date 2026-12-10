/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import EmployeeImportReview from "@/components/employees/EmployeeImportReview";

export default async function Page({ params }: { params: Promise<{ appId: string; importId: string }> }) {
  const { appId, importId } = await params;
  return <EmployeeImportReview appId={appId} importId={importId} />;
}
