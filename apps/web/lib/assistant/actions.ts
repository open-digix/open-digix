/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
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
  CustomerActionResult,
} from "./server";

export async function proposeAiAction(
  appId: string,
  body: {
    question?: string;
    plan?: unknown;
    batch?: unknown;
    conversationId?: string;
  },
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
