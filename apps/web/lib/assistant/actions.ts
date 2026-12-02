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

"use server";

import {
  askAiServer,
  getAssistantServerApiMode,
  suggestWorkflowServer,
} from "./server";
import type {
  AiMockSimulationMode,
  AskActionResult,
  SuggestActionResult,
} from "./types";

export async function askAction(
  appId: string,
  question: string,
  options?: { mockMode?: AiMockSimulationMode },
): Promise<AskActionResult> {
  return askAiServer(appId, question, options);
}

export async function suggestAction(
  appId: string,
  version: number,
  options?: { mockMode?: AiMockSimulationMode },
): Promise<SuggestActionResult> {
  return suggestWorkflowServer(appId, version, options);
}

export async function getAssistantModeAction(): Promise<"mock" | "api"> {
  return getAssistantServerApiMode();
}
