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

import type {
  DataSource,
  DataSourceQuery,
  DataSourceListResult,
  DataSourceSubmitOptions,
  DataSourceActionOptions,
  DataSourceOperationResult,
  SourcedMetricResult,
} from "./types";
import {
  runtimeListAction,
  runtimeGetAction,
  runtimeSubmitAction,
  runtimeRunAction,
  runtimeMetricsAction,
} from "./actions";

export class ApiDataSource implements DataSource {
  public readonly isMock = false;
  private readonly appId: string;

  constructor(appId: string) {
    this.appId = appId;
  }

  public getAppId(): string {
    return this.appId;
  }

  public async getMetrics(resource: string): Promise<SourcedMetricResult> {
    const res = await runtimeMetricsAction(this.appId, resource);
    if (!res.ok || !res.data) {
      const err = new Error(res.message || "Không thể tải chỉ số từ nguồn.");
      Object.assign(err, { status: res.status, code: res.code });
      throw err;
    }
    return res.data;
  }

  public async list(
    resource: string,
    query?: DataSourceQuery
  ): Promise<DataSourceListResult> {
    const res = await runtimeListAction({
      appId: this.appId,
      featureId: query?.featureId,
      resource,
      query: {
        limit: query?.limit,
        cursor: query?.cursor,
        parentId: query?.parentId,
        status: query?.status || (query?.filter?.status as string | undefined),
        materialId: query?.materialId || (query?.filter?.materialId as string | undefined),
      },
    });

    if (!res.ok) {
      const err = new Error(res.message || "Lỗi tải danh sách dữ liệu.");
      Object.assign(err, {
        status: res.status,
        code: res.code,
        issues: res.issues,
      });
      throw err;
    }

    return {
      items: res.data?.items || [],
      nextCursor: res.data?.nextCursor || null,
    };
  }

  public async get(
    resource: string,
    id: string,
    options?: { parentId?: string; featureId?: string }
  ): Promise<Record<string, unknown> | null> {
    const res = await runtimeGetAction({
      appId: this.appId,
      featureId: options?.featureId,
      resource,
      id,
      parentId: options?.parentId,
    });

    if (!res.ok) {
      if (res.status === 404) {
        return null;
      }
      const err = new Error(res.message || "Lỗi tải chi tiết bản ghi.");
      Object.assign(err, {
        status: res.status,
        code: res.code,
        issues: res.issues,
      });
      throw err;
    }

    return res.data || null;
  }

  public async submit(
    resource: string,
    action: string,
    data: Record<string, unknown>,
    options?: DataSourceSubmitOptions
  ): Promise<DataSourceOperationResult> {
    const key =
      options?.idempotencyKey ||
      (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `client-key-${Date.now()}-${Math.random()}`);

    const res = await runtimeSubmitAction({
      appId: this.appId,
      featureId: options?.featureId,
      resource,
      action,
      data,
      parentId: options?.parentId,
      idempotencyKey: key,
    });

    if (!res.ok) {
      return {
        success: false,
        status: res.status,
        code: res.code,
        message: res.message,
        issues: res.issues,
      };
    }

    const createdId = (res.data?.id as string) || undefined;
    return {
      success: true,
      id: createdId,
      message: res.message || "Đã tạo bản ghi thành công.",
      data: res.data,
      status: res.status,
    };
  }

  public async runAction(
    resource: string,
    action: string,
    payload?: Record<string, unknown>,
    options?: DataSourceActionOptions
  ): Promise<DataSourceOperationResult> {
    const key =
      options?.idempotencyKey ||
      (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `client-key-${Date.now()}-${Math.random()}`);

    const targetId = (payload?.id as string) || undefined;

    const res = await runtimeRunAction({
      appId: this.appId,
      featureId: options?.featureId,
      resource,
      action,
      id: targetId,
      parentId: options?.parentId,
      payload,
      idempotencyKey: key,
      expectedStage: options?.expectedStage || (payload?.expectedStage as string),
      expectedVersion:
        options?.expectedVersion !== undefined
          ? options.expectedVersion
          : (payload?.expectedVersion as number),
      reason: options?.reason || (payload?.reason as string | undefined),
    });

    if (!res.ok) {
      return {
        success: false,
        status: res.status,
        code: res.code,
        message: res.message,
        issues: res.issues,
      };
    }

    return {
      success: true,
      message: res.message || "Đã thực hiện hành động thành công.",
      data: res.data,
      status: res.status,
    };
  }
}
