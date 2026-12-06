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

"use client";

import React, { useState, useMemo, useCallback, useEffect, useRef } from "react";
import { issueFieldSelector, issueFixHint } from "../../lib/app-config/issue-focus";
import { useRouter } from "next/navigation";
import { useSurface } from "../workspace/SurfaceProvider";
import { buildSurfaceUrl } from "../../lib/surface";
import type {
  AppDraftDefinitionV25,
  AppDraftFeature,
  AppDraftPage,
  AppDraftRole,
  AppVersionStatus,
  CatalogFeature,
  PublishDraftResponse,
  ValidateDraftIssue,
} from "../../lib/app-config/types";
import type { PublishedAppV25 } from "../../lib/app-runtime/types";
import {
  createDraftVersionAction,
  getDraftV25Action,
  saveDraftV25Action,
  validateDraftAction,
} from "../../lib/app-config/actions";
import {
  formatIssueMessageVi,
  groupIssuesForDisplay,
  parseIssuePath,
  sanitizeDraftDefinitionV25,
  type BuilderTabId,
  type ParsedIssueTarget,
} from "../../lib/app-config/issue-messages";
import { computeDraftDiffV25 } from "../../lib/app-config/diff-v25";
import { syncAutoPresetRolesForFeatures } from "../../lib/app-config/role-presets";
import { buildDefaultAppLayout } from "../../lib/app-config/default-layout";
import { suggestAction } from "../../lib/assistant/actions";
import type { AiCitation } from "../../lib/assistant/types";
import { useUnsavedChangesGuard } from "../../lib/tenant/useUnsavedChangesGuard";
import AiSuggestionModal from "./AiSuggestionModal";
import FeaturesTab from "./FeaturesTab";
import PagesTab from "./PagesTab";
import RolesTab from "./RolesTab";
import PreviewTab from "./PreviewTab";
import PublishTab from "./PublishTab";
import SharingTab from "./SharingTab";
import AiSourcesTab from "./AiSourcesTab";
import MembersTab from "./MembersTab";

export interface AppDesignerV25Props {
  initialDraft: AppDraftDefinitionV25;
  initialDraftStatus?: AppVersionStatus | string;
  initialLockVersion: number;
  initialSnapshotChecksum?: string;
  initialLatestPublished?: PublishedAppV25 | null;
  catalogFeatures: CatalogFeature[];
  canEdit?: boolean;
  canPublish?: boolean;
  isTenantAdmin?: boolean;
  currentMembershipId?: string;
  initialMissingPublisherRole?: boolean;
  canhBao?: string;
}

function generateIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `draft-save-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function AppDesignerV25({
  initialDraft,
  initialDraftStatus = "draft",
  initialLockVersion,
  initialSnapshotChecksum,
  initialLatestPublished = null,
  catalogFeatures,
  canEdit = true,
  canPublish = false,
  isTenantAdmin = false,
  currentMembershipId,
  initialMissingPublisherRole = false,
  canhBao,
}: AppDesignerV25Props) {
  const router = useRouter();
  const { appUrl } = useSurface();

  const [draft, setDraft] = useState<AppDraftDefinitionV25>(initialDraft);
  const [draftStatus, setDraftStatus] = useState<AppVersionStatus | string>(
    initialDraftStatus,
  );
  const [missingPublisherRole, setMissingPublisherRole] = useState<boolean>(
    initialMissingPublisherRole,
  );
  const [latestPublishedApp, setLatestPublishedApp] =
    useState<PublishedAppV25 | null>(initialLatestPublished);
  const [savedSnapshot, setSavedSnapshot] = useState<string>(() =>
    JSON.stringify(initialDraft),
  );
  const [lockVersion, setLockVersion] = useState<number>(initialLockVersion);
  const [snapshotChecksum, setSnapshotChecksum] = useState<string>(
    initialSnapshotChecksum || "",
  );
  const [activeTab, setActiveTab] = useState<BuilderTabId>("features");
  const [showWarning, setShowWarning] = useState<boolean>(
    canhBao === "chua-luu-chuc-nang",
  );

  // Save / Reload / Validate / New Draft states
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isReloading, setIsReloading] = useState<boolean>(false);
  const [isValidating, setIsValidating] = useState<boolean>(false);
  const [isCreatingNewDraft, setIsCreatingNewDraft] = useState<boolean>(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isConflict, setIsConflict] = useState<boolean>(false);

  // Gợi ý cấu hình bằng AI (F09 / B13b)
  const [isRequestingAiSuggest, setIsRequestingAiSuggest] = useState(false);
  const [isApplyingAiSuggest, setIsApplyingAiSuggest] = useState(false);
  const [aiSuggestionState, setAiSuggestionState] = useState<{
    suggestion: AppDraftDefinitionV25;
    lockVersion: number;
    citations: readonly AiCitation[];
  } | null>(null);
  const [aiSuggestError, setAiSuggestError] = useState<string | null>(null);
  const [aiSuggestApplyConflict, setAiSuggestApplyConflict] = useState(false);
  const [pendingIdempotencyKey, setPendingIdempotencyKey] = useState<string>("");
  const [unlockedPresetRoles, setUnlockedPresetRoles] = useState<Set<string>>(
    () => new Set(),
  );

  const effectiveCanEdit = canEdit && draftStatus === "draft";

  // Validation issues & active focus target
  const [issues, setIssues] = useState<ValidateDraftIssue[]>([]);
  const [validationValid, setValidationValid] = useState<boolean | null>(null);
  const [highlightedTarget, setHighlightedTarget] =
    useState<ParsedIssueTarget | null>(null);

  const isDirty = useMemo(
    () => JSON.stringify(draft) !== savedSnapshot,
    [draft, savedSnapshot],
  );

  const { confirmDiscard } = useUnsavedChangesGuard({
    isDirty,
    message: "Bản nháp có thay đổi chưa lưu. Bạn có chắc muốn rời khỏi trang?",
  });

  const markDraftEdited = useCallback((updater: (prev: AppDraftDefinitionV25) => AppDraftDefinitionV25) => {
    setDraft((prev) => updater(prev));
    setSaveMessage(null);
    setSaveError(null);
    setValidationValid(null);
    setPendingIdempotencyKey("");
  }, []);

  const handleChangeFeatures = useCallback(
    (nextFeatures: AppDraftFeature[]) => {
      markDraftEdited((prev) => {
        const prevEnabled = catalogFeatures.filter((cf) =>
          prev.features.some((ef) => ef.id === cf.id),
        );
        const nextEnabled = catalogFeatures.filter((cf) =>
          nextFeatures.some((ef) => ef.id === cf.id),
        );
        const nextRoles = syncAutoPresetRolesForFeatures({
          roles: prev.roles,
          prevEnabledFeatures: prevEnabled,
          nextEnabledFeatures: nextEnabled,
          manuallyUnlockedRoleIds: unlockedPresetRoles,
        });
        return { ...prev, features: nextFeatures, roles: nextRoles };
      });
    },
    [markDraftEdited, catalogFeatures, unlockedPresetRoles],
  );

  const handleDisableFeatureWithCleanup = useCallback(
    (featureId: string, permissionsToRemove: string[]) => {
      markDraftEdited((prev) => {
        const nextFeatures = prev.features.filter((f) => f.id !== featureId);
        const prevEnabled = catalogFeatures.filter((cf) =>
          prev.features.some((ef) => ef.id === cf.id),
        );
        const nextEnabled = catalogFeatures.filter((cf) =>
          nextFeatures.some((ef) => ef.id === cf.id),
        );
        const nextRoles = syncAutoPresetRolesForFeatures({
          roles: prev.roles,
          prevEnabledFeatures: prevEnabled,
          nextEnabledFeatures: nextEnabled,
          manuallyUnlockedRoleIds: unlockedPresetRoles,
          disabledFeatureCleanup: {
            featureId,
            permissionsToRemove,
          },
        });
        return {
          ...prev,
          features: nextFeatures,
          roles: nextRoles,
        };
      });
    },
    [markDraftEdited, catalogFeatures, unlockedPresetRoles],
  );

  const handleChangePages = useCallback(
    (nextPages: AppDraftPage[]) => {
      markDraftEdited((prev) => ({ ...prev, pages: nextPages }));
    },
    [markDraftEdited],
  );

  const handleChangeRoles = useCallback(
    (nextRoles: AppDraftRole[]) => {
      markDraftEdited((prev) => ({ ...prev, roles: nextRoles }));
    },
    [markDraftEdited],
  );

  const handleSave = useCallback(async (): Promise<boolean> => {
    if (!effectiveCanEdit || isSaving) return false;
    setIsSaving(true);
    setSaveMessage(null);
    setSaveError(null);
    setIsConflict(false);

    // Dùng lại cùng một Idempotency-Key nếu người dùng bấm thử lại sau lỗi mạng
    const idempotencyKey = pendingIdempotencyKey || generateIdempotencyKey();
    setPendingIdempotencyKey(idempotencyKey);

    // Recover a new draft whose initial feature PATCH failed. Wait until save
    // so all features selected in the editor contribute to the preset layout.
    const selected = new Set(draft.features.map((feature) => feature.id));
    const defaults = draft.roles.length === 0 && draft.pages.length === 0 && selected.size > 0
      ? buildDefaultAppLayout(catalogFeatures.filter((feature) => selected.has(feature.id)))
      : null;
    const definitionToSave = defaults && defaults.roles.length > 0
      ? { ...draft, ...defaults }
      : draft;
    const res = await saveDraftV25Action({
      appId: draft.appId,
      version: draft.version,
      lockVersion,
      definition: definitionToSave,
      idempotencyKey,
    });

    setIsSaving(false);

    if (!res.ok) {
      if (res.status === 409 || res.kind === "conflict" || res.code === "VERSION_CONFLICT") {
        setIsConflict(true);
        setSaveError(
          res.error || "Bản nháp đã bị sửa ở nơi khác. Vui lòng tải lại để tiếp tục.",
        );
        return false;
      }

      if (res.status === 422 && res.issues && res.issues.length > 0) {
        setIssues(res.issues);
        setValidationValid(false);
        setSaveError(
          res.error || "Bản nháp còn lỗi cấu hình, chưa thể lưu. Bấm vào từng lỗi bên dưới để sửa.",
        );
        return false;
      }

      setSaveError(res.error || "Không thể lưu bản nháp. Vui lòng thử lại.");
      return false;
    }

    const savedDef = res.definition || definitionToSave;
    setDraft(savedDef);
    setSavedSnapshot(JSON.stringify(savedDef));
    setLockVersion(res.newLockVersion ?? lockVersion + 1);
    if (res.snapshotChecksum) {
      setSnapshotChecksum(res.snapshotChecksum);
    }
    setPendingIdempotencyKey("");
    const savedIssues = res.issues ?? [];
    setIssues(savedIssues);
    setValidationValid(savedIssues.length === 0);
    setHighlightedTarget(null);
    setSaveMessage(
      savedIssues.length > 0
        ? `Đã lưu bản nháp nhưng còn ${savedIssues.length} lỗi cần sửa. Bản nháp chưa thể xem trước hoặc xuất bản.`
        : "Đã lưu bản nháp thành công.",
    );
    return true;
  }, [effectiveCanEdit, isSaving, pendingIdempotencyKey, draft, lockVersion, catalogFeatures]);

  const handleReload = useCallback(async () => {
    setIsReloading(true);
    try {
      const res = await getDraftV25Action(draft.appId, draft.version);
      if (res.ok && res.draft && res.lockVersion !== undefined) {
        setDraft(res.draft);
        setSavedSnapshot(JSON.stringify(res.draft));
        setLockVersion(res.lockVersion);
        if (res.draftStatus) {
          setDraftStatus(res.draftStatus);
        }
        if (res.snapshotChecksum) {
          setSnapshotChecksum(res.snapshotChecksum);
        }
        setIsConflict(false);
        setSaveError(null);
        setIssues([]);
        setHighlightedTarget(null);
        setPendingIdempotencyKey("");
        setSaveMessage("Đã tải lại phiên bản mới nhất của bản nháp.");
      } else {
        router.refresh();
      }
    } catch {
      router.refresh();
    } finally {
      setIsReloading(false);
    }
  }, [draft.appId, draft.version, router]);

  const handleValidate = useCallback(async () => {
    if (isValidating) return;
    setIsValidating(true);
    setSaveError(null);
    setSaveMessage(null);
    setIsConflict(false);

    const idempotencyKey = pendingIdempotencyKey || generateIdempotencyKey();
    setPendingIdempotencyKey(idempotencyKey);

    const res = await validateDraftAction(draft.appId, {
      version: draft.version,
      ...(effectiveCanEdit
        ? { lockVersion, definition: draft, idempotencyKey }
        : {}),
    });

    setIsValidating(false);

    if (res.newLockVersion !== undefined) {
      setLockVersion(res.newLockVersion);
      setSavedSnapshot(JSON.stringify(draft));
      setPendingIdempotencyKey("");
    }
    if (res.snapshotChecksum) {
      setSnapshotChecksum(res.snapshotChecksum);
    }

    if (!res.ok) {
      if (res.status === 409 || res.kind === "conflict") {
        setIsConflict(true);
        setSaveError(
          res.error || "Bản nháp đã bị sửa ở nơi khác. Vui lòng tải lại.",
        );
        return;
      }
      setSaveError(res.error || "Không thể kiểm tra bản nháp.");
      return;
    }

    setIssues(res.issues || []);
    setValidationValid(res.valid);
    if (res.valid) {
      setHighlightedTarget(null);
      setSaveMessage("Bản nháp hợp lệ.");
    }
  }, [effectiveCanEdit, isValidating, pendingIdempotencyKey, draft, lockVersion]);

  const handlePublished = useCallback(
    (published: PublishDraftResponse) => {
      setDraftStatus("published");
      setLockVersion(published.lockVersion);
      if (published.checksum) {
        setSnapshotChecksum(published.checksum);
      }
      setLatestPublishedApp({
        ...structuredClone(draft),
        version: published.version,
      } as PublishedAppV25);
      setIsConflict(false);
      setSaveError(null);
      setIssues([]);
      setSaveMessage(`Đã xuất bản phiên bản ${published.version} thành công.`);
    },
    [draft],
  );

  const handleCreateNewDraft = useCallback(async () => {
    if (!canEdit || isCreatingNewDraft) return;
    setIsCreatingNewDraft(true);
    setSaveError(null);
    setSaveMessage(null);

    try {
      const res = await createDraftVersionAction({
        appId: draft.appId,
        baseVersion: draft.version,
      });

      if (res.ok && res.created) {
        const nextVer = res.created.version;
        const loaded = await getDraftV25Action(draft.appId, nextVer);
        if (loaded.ok && loaded.draft && loaded.lockVersion !== undefined) {
          setDraft(loaded.draft);
          setSavedSnapshot(JSON.stringify(loaded.draft));
          setDraftStatus(loaded.draftStatus ?? "draft");
          setLockVersion(loaded.lockVersion);
          setSnapshotChecksum(loaded.snapshotChecksum ?? res.created.snapshotChecksum ?? "");
          setIssues([]);
          setValidationValid(null);
          setSaveMessage(`Đã tạo bản nháp phiên bản ${nextVer} để tiếp tục chỉnh sửa.`);
          router.replace(`/builder/${draft.appId}?version=${nextVer}`);
        } else {
          router.push(`/builder/${draft.appId}?version=${nextVer}`);
        }
        return;
      }

      if (res.status === 409) {
        // Đã có bản nháp đang mở -> mở bản nháp hiện có
        const targetVer = res.existingVersion ?? draft.version + 1;
        const loaded = await getDraftV25Action(draft.appId, targetVer);
        if (loaded.ok && loaded.draft && loaded.lockVersion !== undefined) {
          setDraft(loaded.draft);
          setSavedSnapshot(JSON.stringify(loaded.draft));
          setDraftStatus(loaded.draftStatus ?? "draft");
          setLockVersion(loaded.lockVersion);
          setSnapshotChecksum(loaded.snapshotChecksum ?? "");
          setIssues([]);
          setValidationValid(null);
          setSaveMessage(
            `Đã mở bản nháp phiên bản ${loaded.draft.version} đang có sẵn.`,
          );
          router.replace(`/builder/${draft.appId}?version=${loaded.draft.version}`);
          return;
        }
      }

      setSaveError(res.error || "Không thể tạo bản nháp mới.");
    } catch {
      setSaveError("Không thể tạo bản nháp mới. Vui lòng thử lại.");
    } finally {
      setIsCreatingNewDraft(false);
    }
  }, [canEdit, isCreatingNewDraft, draft.appId, draft.version, router]);

  // Viền đỏ quanh đúng chỗ cần sửa; bỏ viền khi đóng lời nhắc hoặc đổi thẻ
  const tabPanelRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const panel = tabPanelRef.current;
    if (!panel) return;
    panel.querySelectorAll(".issue-focus").forEach((el) => el.classList.remove("issue-focus"));
    if (!highlightedTarget || highlightedTarget.tab !== activeTab) return;
    const selector = issueFieldSelector(highlightedTarget);
    if (!selector) return;
    // Chờ thẻ con chọn đúng trang / thành phần rồi mới tìm phần tử
    const timer = setTimeout(() => {
      const el = panel.querySelector(selector) as HTMLElement | null;
      if (!el) return;
      el.classList.add("issue-focus");
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 120);
    return () => clearTimeout(timer);
  }, [highlightedTarget, activeTab]);

  const handleJumpToIssue = useCallback((issue: ValidateDraftIssue) => {
    const parsed = parseIssuePath(issue.path);
    setActiveTab(parsed.tab);
    setHighlightedTarget({ ...parsed, message: formatIssueMessageVi(issue) });
  }, []);

  // Checklist "Đi tới sửa": chuyển thẻ, cuộn tới đúng chỗ và viền đỏ kèm lời nhắc
  const handleJumpToTarget = useCallback((path: string, message?: string) => {
    const parsed = parseIssuePath(path);
    setActiveTab(parsed.tab);
    setHighlightedTarget({ ...parsed, message });
  }, []);

  const handleRequestAiSuggestion = useCallback(async () => {
    if (!effectiveCanEdit || isRequestingAiSuggest) return;
    setSaveError(null);
    setSaveMessage(null);
    setAiSuggestError(null);
    setAiSuggestApplyConflict(false);

    if (validationValid === true) {
      setSaveMessage(
        "Bản nháp hiện tại đã hợp lệ, không có lỗi cần gợi ý bằng AI.",
      );
      return;
    }

    setIsRequestingAiSuggest(true);
    try {
      const res = await suggestAction(draft.appId, draft.version, {
        definition: draft as unknown as Record<string, unknown>,
        baseLockVersion: lockVersion,
        ...(snapshotChecksum ? { baseSnapshotChecksum: snapshotChecksum } : {}),
      });
      if (!res.ok) {
        if (res.status === 409) {
          setIsConflict(true);
        }
        setSaveError(
          res.error || "Không thể yêu cầu gợi ý cấu hình từ AI.",
        );
        return;
      }

      const payload = res.response;
      if (payload.status === "unavailable") {
        setSaveError(
          payload.reason === "disabled"
            ? "Trợ lý chưa bật cho ứng dụng này"
            : "Tạm thời không tạo được gợi ý cấu hình. Vui lòng thử lại sau.",
        );
        return;
      }
      if (payload.status === "no_evidence") {
        setSaveError(
          "Chưa tìm thấy đủ căn cứ trong nguồn đang dùng để đề xuất cấu hình.",
        );
        return;
      }

      const sanitized = sanitizeDraftDefinitionV25(
        payload.suggestion as unknown as AppDraftDefinitionV25,
      );
      setAiSuggestionState({
        suggestion: sanitized,
        lockVersion: payload.lockVersion,
        citations: payload.citations,
      });
    } catch {
      setSaveError("Tạm thời không tạo được gợi ý cấu hình. Vui lòng thử lại sau.");
    } finally {
      setIsRequestingAiSuggest(false);
    }
  }, [
    effectiveCanEdit,
    isRequestingAiSuggest,
    draft,
    lockVersion,
    snapshotChecksum,
    validationValid,
  ]);

  const handleApplyAiSuggestion = useCallback(async () => {
    if (!aiSuggestionState || isApplyingAiSuggest) return;
    setIsApplyingAiSuggest(true);
    setAiSuggestError(null);
    setAiSuggestApplyConflict(false);

    try {
      const sanitized = sanitizeDraftDefinitionV25(aiSuggestionState.suggestion);
      const res = await saveDraftV25Action({
        appId: draft.appId,
        version: draft.version,
        lockVersion: aiSuggestionState.lockVersion,
        definition: sanitized,
        idempotencyKey: generateIdempotencyKey(),
      });

      if (!res.ok) {
        if (res.status === 409 || res.kind === "conflict") {
          setAiSuggestApplyConflict(true);
          setIsConflict(true);
          setAiSuggestError(
            "Bản nháp đã bị thay đổi ở nơi khác. Vui lòng tải lại trước khi áp dụng.",
          );
          return;
        }
        if (res.issues && res.issues.length > 0) {
          setIssues(res.issues);
          setValidationValid(false);
        }
        setAiSuggestError(
          res.error || "Không thể lưu gợi ý cấu hình từ AI.",
        );
        return;
      }

      const appliedDef = res.definition ?? sanitized;
      setDraft(appliedDef);
      setSavedSnapshot(JSON.stringify(appliedDef));
      if (typeof res.newLockVersion === "number") {
        setLockVersion(res.newLockVersion);
      }
      if (res.snapshotChecksum) {
        setSnapshotChecksum(res.snapshotChecksum);
      }
      const appliedIssues = res.issues ?? [];
      setIssues(appliedIssues);
      setValidationValid(appliedIssues.length === 0);
      setAiSuggestionState(null);
      setSaveMessage(
        appliedIssues.length > 0
          ? `Đã áp dụng và lưu gợi ý, nhưng còn ${appliedIssues.length} lỗi cần sửa.`
          : "Đã áp dụng và lưu gợi ý cấu hình từ AI.",
      );
    } catch {
      setAiSuggestError("Không thể kết nối máy chủ để lưu gợi ý cấu hình.");
    } finally {
      setIsApplyingAiSuggest(false);
    }
  }, [aiSuggestionState, isApplyingAiSuggest, draft.appId, draft.version]);

  const aiSuggestionDiff = useMemo(() => {
    if (!aiSuggestionState) return null;
    return computeDraftDiffV25(
      aiSuggestionState.suggestion,
      draft as unknown as PublishedAppV25,
      catalogFeatures,
    );
  }, [aiSuggestionState, draft, catalogFeatures]);

  const handleBackToList = () => {
    if (!confirmDiscard()) return;
    router.push("/builder");
  };

  const groupedIssues = useMemo(
    () => groupIssuesForDisplay(issues, draft, catalogFeatures),
    [issues, draft, catalogFeatures],
  );

  const startingPointLabel =
    draft.startingPoint === "erp"
      ? "Bắt đầu với ERP"
      : draft.startingPoint === "crm"
        ? "Bắt đầu với CRM"
        : draft.startingPoint === "blank"
          ? "Tạo từ trống"
          : "Không ghi nhận lối vào";

  const hasMaterialsFeature = useMemo(
    () => draft.features.some((f) => f.id === "erp.materials"),
    [draft.features],
  );

  const tabs: Array<{ id: BuilderTabId; label: string; count?: number }> = [
    { id: "features", label: "Chức năng", count: draft.features.length },
    { id: "roles", label: "Vai trò", count: draft.roles.length },
    { id: "pages", label: "Trang & menu", count: draft.pages.length },
    { id: "preview", label: "Xem trước" },
    { id: "publish", label: "Xuất bản" },
    ...(hasMaterialsFeature ? [{ id: "sharing" as const, label: "Chia sẻ" }] : []),
    ...(isTenantAdmin ? [{ id: "members" as const, label: "Thành viên" }] : []),
    { id: "ai", label: "Trợ lý AI" },
  ];

  const versionStatusLabel =
    draftStatus === "published"
      ? `Phiên bản ${draft.version} đã xuất bản`
      : draftStatus === "failed"
        ? `Phiên bản ${draft.version} · Xuất bản lỗi`
        : draftStatus === "reconciliation_required"
          ? `Phiên bản ${draft.version} · Đang đối soát`
          : `Phiên bản nháp ${draft.version}`;

  return (
    <div className="page app-designer-v25" data-testid="app-designer-v25">
      {/* Cảnh báo chưa lưu chức năng từ bước tạo mới */}
      {showWarning && (
        <div
          className="info-banner"
          role="alert"
          style={{
            marginBottom: 16,
            borderColor: "var(--ws-warning)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
          }}
        >
          <span>
            <strong>Đã tạo bản nháp nhưng chưa lưu được chức năng đã chọn.</strong>{" "}
            Hãy chọn lại chức năng ở thẻ &quot;Chức năng&quot; rồi bấm Lưu.
          </span>
          <button
            type="button"
            className="button secondary"
            style={{ padding: "2px 8px", height: "auto", fontSize: 12 }}
            onClick={() => setShowWarning(false)}
          >
            Đóng
          </button>
        </div>
      )}

      {/* Header */}
      <header
        className="page-header"
        style={{ marginBottom: 18, flexWrap: "wrap", gap: 12 }}
      >
        <div>
          <div className="eyebrow">TRÌNH THIẾT KẾ ỨNG DỤNG</div>
          <h1 style={{ margin: "4px 0" }}>{draft.name}</h1>
          <p style={{ color: "var(--ws-muted)", margin: 0, fontSize: 13 }}>
            {startingPointLabel} · {versionStatusLabel}
            {isDirty && (
              <span
                className="badge"
                style={{
                  marginLeft: 8,
                  fontSize: 11,
                  color: "var(--ws-warning)",
                }}
                data-testid="unsaved-badge"
              >
                Chưa lưu thay đổi
              </span>
            )}
          </p>
        </div>

        <div
          className="page-header-actions"
          style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}
        >
          <button
            type="button"
            className="button secondary"
            onClick={handleBackToList}
          >
            ← Danh sách ứng dụng
          </button>
          {draftStatus === "published" ? (
            <>
              <a
                href={buildSurfaceUrl(appUrl, `/app/${draft.appId}`)}
                className="button secondary"
                data-testid="header-open-app-link"
              >
                Mở ứng dụng
              </a>
              {canEdit && (
                <button
                  type="button"
                  className="button primary"
                  onClick={handleCreateNewDraft}
                  disabled={isCreatingNewDraft}
                  data-testid="btn-create-new-draft"
                >
                  {isCreatingNewDraft
                    ? "Đang tạo bản nháp..."
                    : "Tạo bản nháp mới để sửa"}
                </button>
              )}
            </>
          ) : (
            <>
              {effectiveCanEdit && (
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => void handleRequestAiSuggestion()}
                  disabled={isRequestingAiSuggest || isSaving || isValidating}
                  data-testid="btn-ai-suggest"
                >
                  {isRequestingAiSuggest ? "Đang gợi ý..." : "Gợi ý bằng AI"}
                </button>
              )}
              <button
                type="button"
                className="button secondary"
                onClick={handleValidate}
                disabled={isValidating || isSaving}
                data-testid="btn-validate-draft"
              >
                {isValidating ? "Đang kiểm tra..." : "Kiểm tra"}
              </button>
              {effectiveCanEdit && (
                <button
                  type="button"
                  className="button primary"
                  onClick={handleSave}
                  disabled={isSaving || isValidating}
                  data-testid="btn-save-draft"
                >
                  {isSaving ? "Đang lưu..." : "Lưu"}
                </button>
              )}
            </>
          )}
        </div>
      </header>

      {/* Banner phiên bản đã xuất bản (chỉ đọc) */}
      {draftStatus === "published" && (
        <div
          className="info-banner"
          role="status"
          style={{
            marginBottom: 16,
            borderColor: "var(--ws-success)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 10,
          }}
          data-testid="published-readonly-banner"
        >
          <span>
            <strong>Phiên bản {draft.version} đã xuất bản.</strong> Chế độ chỉ xem để bảo toàn ứng dụng đang chạy.
          </span>
          {canEdit && (
            <button
              type="button"
              className="button primary"
              onClick={handleCreateNewDraft}
              disabled={isCreatingNewDraft}
              data-testid="btn-create-new-draft-banner"
            >
              {isCreatingNewDraft
                ? "Đang tạo bản nháp..."
                : "Tạo bản nháp mới để sửa"}
            </button>
          )}
        </div>
      )}

      {/* Banner Xung đột 409 */}
      {isConflict && (
        <div
          className="info-banner"
          role="alert"
          style={{
            marginBottom: 16,
            borderColor: "var(--ws-warning)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 10,
          }}
          data-testid="conflict-banner"
        >
          <span>
            <strong>Bản nháp đã bị sửa ở nơi khác.</strong> Vui lòng tải lại để tránh ghi đè thay đổi.
          </span>
          <button
            type="button"
            className="button primary"
            disabled={isReloading}
            onClick={handleReload}
            data-testid="btn-reload-draft"
          >
            {isReloading ? "Đang tải lại..." : "Tải lại"}
          </button>
        </div>
      )}

      {/* Banner Thành công */}
      {saveMessage && !saveError && (
        <div
          className="info-banner"
          role="status"
          style={{ marginBottom: 16 }}
          data-testid="designer-success-banner"
        >
          {saveMessage}
        </div>
      )}

      {/* Banner Lỗi chung */}
      {saveError && !isConflict && (
        <div
          className="info-banner"
          role="alert"
          style={{ marginBottom: 16, borderColor: "var(--ws-danger)" }}
          data-testid="designer-error-banner"
        >
          <span style={{ color: "var(--ws-danger)" }}>{saveError}</span>
        </div>
      )}

      {/* Bảng danh sách lỗi kiểm tra (422) – gom theo vai trò/mã lỗi, bấm nhảy đúng vị trí */}
      {groupedIssues.length > 0 && (
        <div
          className="panel"
          style={{
            padding: 16,
            marginBottom: 18,
            border: "1px solid var(--ws-danger)",
          }}
          data-testid="validation-issues-panel"
          role="region"
          aria-label="Danh sách lỗi cấu hình"
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: 10,
            }}
          >
            <strong style={{ color: "var(--ws-danger)", fontSize: 14 }}>
              Phát hiện {groupedIssues.length} nhóm lỗi cần sửa trước khi xem trước / xuất bản
            </strong>
          </div>
          <ul
            style={{
              listStyle: "none",
              padding: 0,
              margin: 0,
              display: "flex",
              flexDirection: "column",
              gap: 6,
            }}
          >
            {groupedIssues.map((item, idx) => (
              <li key={item.key}>
                <button
                  type="button"
                  onClick={() => handleJumpToIssue(item.firstIssue)}
                  className="designer-issue-item"
                  style={{
                    width: "100%",
                    textAlign: "left",
                    padding: "8px 12px",
                    borderRadius: 8,
                    border: "1px solid var(--ws-border)",
                    background: "var(--ws-bg-surface-2)",
                    cursor: "pointer",
                    color: "var(--ws-text)",
                    fontSize: 13,
                  }}
                  data-testid={`issue-item-${idx}`}
                >
                  <div style={{ fontWeight: 700, color: "var(--ws-danger)" }}>
                    {item.location}
                  </div>
                  <div style={{ marginTop: 2 }}>{item.message}</div>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Thanh 4 thẻ: Chức năng · Trang & menu · Vai trò · Xem trước */}
      <div
        role="tablist"
        aria-label="Các phần thiết kế ứng dụng"
        className="tabs"
        style={{ marginBottom: 18 }}
      >
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`designer-tab-${tab.id}`}
              aria-selected={isActive}
              aria-controls={`designer-panel-${tab.id}`}
              className={`tab ${isActive ? "active" : ""}`}
              onClick={() => {
                setActiveTab(tab.id);
                setHighlightedTarget(null);
              }}
              data-testid={`tab-${tab.id}`}
            >
              {tab.label}
              {tab.count !== undefined ? ` (${tab.count})` : ""}
            </button>
          );
        })}
      </div>

      {/* Nội dung thẻ đang chọn */}
      <div
        id={`designer-panel-${activeTab}`}
        ref={tabPanelRef}
        role="tabpanel"
        aria-labelledby={`designer-tab-${activeTab}`}
      >
        {highlightedTarget?.message && highlightedTarget.tab === activeTab && (
          <div className="issue-fix-hint" role="alert" data-testid="issue-fix-hint">
            <div>
              <strong>Cần sửa ở đây: </strong>
              {highlightedTarget.message}
              <div className="issue-fix-hint-sub">
                {issueFixHint(
                  highlightedTarget,
                  draft.pages.map((p) => p.label || p.id),
                )}{" "}
                Sửa xong bấm Lưu bản nháp.
              </div>
            </div>
            <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
              <button
                type="button"
                className="button secondary"
                onClick={() => {
                  setHighlightedTarget(null);
                  setActiveTab("publish");
                }}
              >
                Về thẻ Xuất bản
              </button>
              <button
                type="button"
                className="button secondary"
                onClick={() => setHighlightedTarget(null)}
              >
                Đã hiểu
              </button>
            </div>
          </div>
        )}
        {activeTab === "features" && (
          <FeaturesTab
            selectedFeatures={draft.features}
            catalogFeatures={catalogFeatures}
            pages={draft.pages}
            roles={draft.roles}
            canEdit={effectiveCanEdit}
            onChangeFeatures={handleChangeFeatures}
            onDisableFeatureWithCleanup={handleDisableFeatureWithCleanup}
            highlightedFeatureIndex={
              highlightedTarget?.tab === "features"
                ? highlightedTarget.featureIndex
                : undefined
            }
          />
        )}

        {activeTab === "pages" && (
          <PagesTab
            pages={draft.pages}
            enabledFeatures={draft.features}
            catalogFeatures={catalogFeatures}
            roles={draft.roles}
            canEdit={effectiveCanEdit}
            onChangePages={handleChangePages}
            highlightedPageIndex={
              highlightedTarget?.tab === "pages"
                ? highlightedTarget.pageIndex
                : undefined
            }
            highlightedComponentIndex={
              highlightedTarget?.tab === "pages"
                ? highlightedTarget.componentIndex
                : undefined
            }
            highlightedField={
              highlightedTarget?.tab === "pages"
                ? highlightedTarget.field
                : undefined
            }
          />
        )}

        {activeTab === "roles" && (
          <RolesTab
            roles={draft.roles}
            enabledFeatures={draft.features}
            catalogFeatures={catalogFeatures}
            pages={draft.pages}
            canEdit={effectiveCanEdit}
            onChangeRoles={handleChangeRoles}
            unlockedPresetRoles={unlockedPresetRoles}
            onUnlockPresetRole={(roleId) =>
              setUnlockedPresetRoles((prev) => new Set([...prev, roleId]))
            }
            highlightedRoleIndex={
              highlightedTarget?.tab === "roles"
                ? highlightedTarget.roleIndex
                : undefined
            }
            highlightedPermissionIndex={
              highlightedTarget?.tab === "roles"
                ? highlightedTarget.permissionIndex
                : undefined
            }
            highlightedField={
              highlightedTarget?.tab === "roles"
                ? highlightedTarget.field
                : undefined
            }
          />
        )}

        {activeTab === "preview" && (
          <PreviewTab
            draft={draft}
            isDirty={isDirty}
            isSaving={isSaving}
            onRequestSave={handleSave}
            onValidationIssues={(previewIssues) => {
              setIssues(previewIssues);
              setValidationValid(false);
            }}
          />
        )}

        {activeTab === "publish" && (
          <PublishTab
            draft={draft}
            draftStatus={draftStatus}
            lockVersion={lockVersion}
            snapshotChecksum={snapshotChecksum}
            isDirty={isDirty}
            isSaving={isSaving}
            isValidating={isValidating}
            issues={issues}
            validationValid={validationValid}
            latestPublishedApp={latestPublishedApp}
            catalogFeatures={catalogFeatures}
            canEdit={canEdit}
            canPublish={canPublish}
            isTenantAdmin={isTenantAdmin}
            initialMissingPublisherRole={missingPublisherRole}
            onPublisherRoleGranted={() => setMissingPublisherRole(false)}
            isCreatingNewDraft={isCreatingNewDraft}
            onRequestSave={handleSave}
            onJumpToTab={(tab) => setActiveTab(tab)}
            onJumpToTarget={handleJumpToTarget}
            onPublished={handlePublished}
            onConflict={(msg) => {
              setIsConflict(true);
              setSaveError(msg);
            }}
            onValidationIssues={(publishIssues) => {
              setIssues(publishIssues);
              setValidationValid(false);
            }}
            onCreateNewDraft={handleCreateNewDraft}
          />
        )}

        {activeTab === "sharing" && hasMaterialsFeature && (
          <SharingTab
            sourceAppId={draft.appId}
            sourceAppName={draft.name}
            canManageSharing={canPublish}
            isTenantAdmin={isTenantAdmin}
            missingPublisherRole={missingPublisherRole}
            onJumpToPublishTab={() => setActiveTab("publish")}
          />
        )}

        {activeTab === "ai" && (
          <AiSourcesTab
            appId={draft.appId}
            appName={draft.name}
            publishedVersion={
              draftStatus === "published"
                ? draft.version
                : (latestPublishedApp?.version ?? null)
            }
            isTenantAdmin={isTenantAdmin}
            canEdit={effectiveCanEdit}
            onJumpToTab={(tab) => setActiveTab(tab)}
          />
        )}

        {activeTab === "members" && isTenantAdmin && (
          <MembersTab
            appId={draft.appId}
            appName={draft.name}
            currentMembershipId={currentMembershipId}
            onJumpToPublishTab={() => setActiveTab("publish")}
          />
        )}
      </div>

      {/* Chi tiết kỹ thuật (thu gọn mặc định – ẩn UUID, lockVersion, checksum, mã quyền thô khỏi giao diện chính) */}
      <details
        className="panel"
        style={{ marginTop: 24, padding: "12px 16px" }}
        data-testid="technical-details-disclosure"
      >
        <summary
          style={{
            cursor: "pointer",
            fontSize: 13,
            fontWeight: 600,
            color: "var(--ws-muted)",
          }}
        >
          Chi tiết kỹ thuật
        </summary>
        <div
          style={{
            marginTop: 12,
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            gap: 10,
            fontSize: 12,
            color: "var(--ws-muted)",
          }}
        >
          <div>
            <strong>Mã ứng dụng:</strong> <code>{draft.appId}</code>
          </div>
          <div>
            <strong>Phiên bản khóa:</strong> <code>v{lockVersion}</code>
          </div>
          <div>
            <strong>Mã kiểm tra (checksum):</strong>{" "}
            <code>{snapshotChecksum || "—"}</code>
          </div>
          <div>
            <strong>Trạng thái kiểm tra:</strong>{" "}
            <code>
              {validationValid === true
                ? "Hợp lệ"
                : validationValid === false
                  ? `${issues.length} lỗi`
                  : "Chưa kiểm tra"}
            </code>
          </div>
        </div>
        {draft.roles.length > 0 && (
          <div style={{ marginTop: 12, fontSize: 12, color: "var(--ws-muted)" }}>
            <strong>Mã quyền theo vai trò:</strong>
            <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
              {draft.roles.map((r) => (
                <li key={r.id}>
                  <code>{r.id}</code>:{" "}
                  <code>{r.permissions.join(", ") || "(chưa có quyền)"}</code>
                </li>
              ))}
            </ul>
          </div>
        )}
      </details>

      {/* Hộp xem trước & xác nhận gợi ý cấu hình từ AI (F09) */}
      <AiSuggestionModal
        isOpen={Boolean(aiSuggestionState)}
        onClose={() => {
          setAiSuggestionState(null);
          setAiSuggestError(null);
          setAiSuggestApplyConflict(false);
        }}
        onApply={() => void handleApplyAiSuggestion()}
        onReloadConflict={() => {
          setAiSuggestionState(null);
          setAiSuggestError(null);
          setAiSuggestApplyConflict(false);
          void handleReload();
        }}
        diff={aiSuggestionDiff}
        citations={aiSuggestionState?.citations ?? []}
        isApplying={isApplyingAiSuggest}
        applyError={aiSuggestError}
        isApplyConflict={aiSuggestApplyConflict}
      />
    </div>
  );
}
