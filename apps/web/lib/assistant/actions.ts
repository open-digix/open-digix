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
  createAiConversationServer,
  getAiConversationServer,
  getAiPolicyServer,
  updateAiPolicyServer,
  listAiConversationsServer,
  suggestWorkflowServer,
  previewCustomerActionServer,
  confirmCustomerActionServer,
} from "./server";
import type { CustomerActionPreview, CustomerActionResult } from "./server";

export async function previewCustomerAction(
  appId: string,
  instruction: string,
): Promise<CustomerActionResult<CustomerActionPreview>> {
  return previewCustomerActionServer(appId, instruction);
}

export async function confirmCustomerAction(
  appId: string,
  token: string,
): Promise<CustomerActionResult<unknown>> {
  return confirmCustomerActionServer(appId, token);
}
import type {
  AiConversationDetail,
  AiConversationSummary,
  AiPolicyActionResult,
  AiTenantPolicyInput,
  AskActionResult,
  ConversationActionResult,
  SuggestActionResult,
  SuggestWorkflowInput,
} from "./types";

export async function askAction(
  appId: string,
  question: string,
  conversationId?: string,
): Promise<AskActionResult> {
  return askAiServer(appId, question, conversationId);
}

export async function createConversationAction(
  appId: string,
  title?: string,
): Promise<ConversationActionResult<AiConversationSummary>> {
  return createAiConversationServer(appId, title);
}

export async function listConversationsAction(
  appId: string,
): Promise<ConversationActionResult<AiConversationSummary[]>> {
  return listAiConversationsServer(appId);
}

export async function getConversationAction(
  appId: string,
  conversationId: string,
): Promise<ConversationActionResult<AiConversationDetail>> {
  return getAiConversationServer(appId, conversationId);
}

export async function getAiPolicyAction(
  appId: string,
): Promise<AiPolicyActionResult> {
  return getAiPolicyServer(appId);
}

export async function updateAiPolicyAction(
  appId: string,
  input: AiTenantPolicyInput,
): Promise<AiPolicyActionResult> {
  return updateAiPolicyServer(appId, input);
}

export async function suggestAction(
  appId: string,
  version: number,
  input?: SuggestWorkflowInput,
): Promise<SuggestActionResult> {
  return suggestWorkflowServer(appId, version, input);
}
