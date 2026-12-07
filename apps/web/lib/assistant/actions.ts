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
  proposeAiActionServer,
  listAiActionsServer,
  getAiActionServer,
  confirmAiActionServer,
  cancelAiActionServer,
  approveAiActionServer,
  rejectAiActionServer,
  restoreAiActionServer,
} from "./server";
import type {
  AiActionProposalView,
  CustomerActionPreview,
  CustomerActionResult,
} from "./server";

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

export async function proposeAiAction(
  appId: string,
  body: { question?: string; plan?: unknown; batch?: unknown },
): Promise<CustomerActionResult<AiActionProposalView>> {
  return proposeAiActionServer(appId, body);
}

export async function listAiActions(
  appId: string,
): Promise<CustomerActionResult<AiActionProposalView[]>> {
  return listAiActionsServer(appId);
}

export async function getAiAction(
  appId: string,
  proposalId: string,
): Promise<CustomerActionResult<AiActionProposalView>> {
  return getAiActionServer(appId, proposalId);
}

export async function confirmAiAction(
  appId: string,
  proposalId: string,
  proposalChecksum: string,
  idempotencyKey?: string,
): Promise<CustomerActionResult<AiActionProposalView>> {
  return confirmAiActionServer(appId, proposalId, proposalChecksum, idempotencyKey);
}

export async function cancelAiAction(
  appId: string,
  proposalId: string,
): Promise<CustomerActionResult<AiActionProposalView>> {
  return cancelAiActionServer(appId, proposalId);
}

export async function approveAiAction(
  appId: string,
  proposalId: string,
): Promise<CustomerActionResult<AiActionProposalView>> {
  return approveAiActionServer(appId, proposalId);
}

export async function rejectAiAction(
  appId: string,
  proposalId: string,
  reason: string,
): Promise<CustomerActionResult<AiActionProposalView>> {
  return rejectAiActionServer(appId, proposalId, reason);
}

export async function restoreAiAction(
  appId: string,
  proposalId: string,
): Promise<CustomerActionResult<AiActionProposalView>> {
  return restoreAiActionServer(appId, proposalId);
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
