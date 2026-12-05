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
