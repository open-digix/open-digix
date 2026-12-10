/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { Suspense } from "react";
import AppTitle from "./AppTitle";
import { resolveAppName } from "./resolve-app-name";

async function LoadAppTitle({ params }: { params: Promise<{ appId: string }> }) {
  const { appId } = await params;
  return <AppTitle name={await resolveAppName(appId)} />;
}

export default function AppLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ appId: string }>;
}) {
  return (
    <>
      <Suspense fallback={null}>
        <LoadAppTitle params={params} />
      </Suspense>
      {children}
    </>
  );
}
