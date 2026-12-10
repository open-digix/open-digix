/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { connection } from "next/server";
import { redirect } from "next/navigation";
import { ASSISTANT_UUID_REGEX } from "../../../lib/assistant/types";
import {
  buildSurfaceUrl,
  getAppUrl,
  getControlUrl,
} from "../../../lib/surface";

interface AssistantPageProps {
  searchParams?: Promise<{ appId?: string }>;
}

export default async function AssistantPage({
  searchParams,
}: AssistantPageProps) {
  await connection();
  const resolved = searchParams ? await searchParams : undefined;
  const trimmedAppId = (resolved?.appId || "").trim();

  if (trimmedAppId && ASSISTANT_UUID_REGEX.test(trimmedAppId)) {
    redirect(buildSurfaceUrl(getAppUrl(), `/app/${trimmedAppId}/tro-ly`));
  }

  redirect(buildSurfaceUrl(getControlUrl(), "/apps"));
}
