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
  AppRole,
  DataSource,
  DataSourceQuery,
  DataSourceListResult,
  DataSourceSubmitOptions,
  DataSourceActionOptions,
  DataSourceOperationResult,
} from "./types";
import { STAGE_LABELS, getNextStage } from "./display";
import { hasPermission } from "./permissions";

interface SyntheticRecord {
  id?: string;
  [key: string]: unknown;
}

export interface MockDataSourceOptions {
  storageKey?: string;
  currentRole?: AppRole;
  currentMembershipId?: string;
}

const sessionMockStoreCache = new Map<string, MockDataSource>();

export function buildMockStorageKey(tenantId?: string, appId?: string): string {
  return `digix_mock_runtime:${(tenantId || "default").trim()}:${(appId || "default").trim()}`;
}

export function getSessionMockDataSource(
  tenantId?: string,
  appId?: string,
  options?: { currentRole?: AppRole; currentMembershipId?: string }
): MockDataSource {
  const storageKey = buildMockStorageKey(tenantId, appId);
  let instance = sessionMockStoreCache.get(storageKey);
  if (!instance) {
    instance = new MockDataSource({
      storageKey,
      currentRole: options?.currentRole,
      currentMembershipId: options?.currentMembershipId,
    });
    sessionMockStoreCache.set(storageKey, instance);
  } else {
    instance.setContext({
      currentRole: options?.currentRole,
      currentMembershipId: options?.currentMembershipId,
    });
  }
  return instance;
}

export function clearSessionMockStoreCache(): void {
  sessionMockStoreCache.clear();
}

export function encodeCursor(offset: number): string {
  if (typeof btoa === "function") {
    return btoa(`offset:${offset}`);
  }
  return Buffer.from(`offset:${offset}`).toString("base64");
}

export function decodeCursor(cursor?: string | null): number {
  if (!cursor) return 0;
  try {
    const raw = typeof atob === "function" ? atob(cursor) : Buffer.from(cursor, "base64").toString("utf-8");
    if (raw.startsWith("offset:")) {
      const parsed = parseInt(raw.slice(7), 10);
      return Number.isNaN(parsed) ? 0 : parsed;
    }
  } catch {
    return 0;
  }
  return 0;
}

export class MockDataSource implements DataSource {
  public readonly isMock = true;
  private data: Record<string, SyntheticRecord[]> = {};
  private readonly storageKey?: string;
  private currentRole?: AppRole;
  private currentMembershipId?: string;

  constructor(options?: MockDataSourceOptions) {
    this.storageKey = options?.storageKey;
    this.currentRole = options?.currentRole;
    this.currentMembershipId = options?.currentMembershipId;
    if (!this.loadFromStorage()) {
      this.resetData();
    }
  }

  public setContext(context: { currentRole?: AppRole; currentMembershipId?: string }) {
    this.currentRole = context.currentRole;
    this.currentMembershipId = context.currentMembershipId;
  }

  private loadFromStorage(): boolean {
    if (!this.storageKey || typeof window === "undefined") {
      return false;
    }
    try {
      const raw = window.sessionStorage?.getItem(this.storageKey);
      if (!raw) return false;
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        this.data = parsed as Record<string, SyntheticRecord[]>;
        return true;
      }
    } catch {
      return false;
    }
    return false;
  }

  private saveToStorage(): void {
    if (!this.storageKey || typeof window === "undefined") {
      return;
    }
    try {
      window.sessionStorage?.setItem(this.storageKey, JSON.stringify(this.data));
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }

  private isSelfRecord(record: SyntheticRecord): boolean {
    const reqId = String(
      record.requesterMembershipId ||
        record.requester_membership_id ||
        record.createdByMembershipId ||
        record.created_by_membership_id ||
        ""
    ).trim();
    if (!reqId) return false;
    if (reqId === "Bạn" || reqId === "membership-dung") return true;
    if (
      this.currentMembershipId &&
      reqId.toLowerCase() === this.currentMembershipId.toLowerCase()
    ) {
      return true;
    }
    return false;
  }

  public resetData() {
    this.data = {
      materials: [
        {
          id: "VT-001",
          sku: "THEP-H150",
          name: "Thép hình H150x150",
          unit: "Cây",
          stock: 120,
          unitPrice: 3250000,
          category: "Sắt thép",
          createdByMembershipId: "membership-dung",
          lockVersion: 1,
          createdAt: "2026-11-20T08:00:00.000Z",
          updatedAt: "2026-11-20T08:00:00.000Z",
          note: "Thép kết cấu mạ kẽm tiêu chuẩn ASTM A36",
        },
        {
          id: "VT-002",
          sku: "XM-HOLCIM",
          name: "Xi măng Holcim đa dụng",
          unit: "Bao 50kg",
          stock: 450,
          unitPrice: 92000,
          category: "Vật liệu thô",
          createdByMembershipId: "membership-dung",
          lockVersion: 1,
          createdAt: "2026-11-20T08:00:00.000Z",
          updatedAt: "2026-11-20T08:00:00.000Z",
          note: "Bảo quản nơi khô ráo, kê cao cách mặt đất tối thiểu 20cm",
        },
        {
          id: "VT-003",
          sku: "ONG-PVC-90",
          name: "Ống nhựa PVC D90 Bình Minh",
          unit: "Cây 4m",
          stock: 80,
          unitPrice: 185000,
          category: "Cấp thoát nước",
          createdByMembershipId: "membership-dung",
          lockVersion: 1,
          createdAt: "2026-11-20T08:00:00.000Z",
          updatedAt: "2026-11-20T08:00:00.000Z",
          note: "Ống thoát nước trục đứng tháp A và tháp B",
        },
        {
          id: "VT-004",
          sku: "SON-MAXILITE",
          name: "Sơn ngoại thất Maxilite",
          unit: "Thùng 18L",
          stock: 35,
          unitPrice: 1200000,
          category: "Sơn hoàn thiện",
          createdByMembershipId: "membership-dung",
          lockVersion: 1,
          createdAt: "2026-11-20T08:00:00.000Z",
          updatedAt: "2026-11-20T08:00:00.000Z",
          note: "Màu xám nhạt hoàn thiện mặt ngoài",
        },
        {
          id: "VT-005",
          sku: "CAT-XAY-TO",
          name: "Cát xây tô sàng lọc",
          unit: "m³",
          stock: 200,
          unitPrice: 280000,
          category: "Vật liệu thô",
          createdByMembershipId: "membership-dung",
          lockVersion: 1,
          createdAt: "2026-11-20T08:00:00.000Z",
          updatedAt: "2026-11-20T08:00:00.000Z",
          note: "Cát vàng hạt trung đã qua sàng lọc bùn sét",
        },
        {
          id: "VT-006",
          sku: "GACH-4LO",
          name: "Gạch Tuynel 4 lỗ 8x8x18",
          unit: "Viên",
          stock: 15000,
          unitPrice: 1350,
          category: "Gạch ngói",
          createdByMembershipId: "membership-dung",
          lockVersion: 1,
          createdAt: "2026-11-20T08:00:00.000Z",
          updatedAt: "2026-11-20T08:00:00.000Z",
          note: "Gạch xây tường ngăn căn hộ",
        },
      ],
      requests: [
        {
          id: "PR-2026-001",
          businessRecordId: "PR-2026-001",
          title: "Mua thép hình đợt 1 DA Nam Long",
          requesterMembershipId: "membership-dung",
          requester: "Nguyễn Văn Hùng",
          status: "draft",
          lockVersion: 1,
          createdAt: "2026-11-20T08:30:00.000Z",
          lines: [
            {
              materialId: "VT-001",
              sku: "THEP-H150",
              name: "Thép hình H150x150",
              quantity: 12,
              unit: "Cây",
            },
            {
              materialId: "VT-002",
              sku: "XM-HOLCIM",
              name: "Xi măng Holcim đa dụng",
              quantity: 50,
              unit: "Bao 50kg",
            },
          ],
          history: [
            {
              action: "Tạo yêu cầu",
              actorMembershipId: "membership-dung",
              occurredAt: "2026-11-20T08:30:00.000Z",
              result: "success",
            },
          ],
        },
        {
          id: "PR-2026-002",
          businessRecordId: "PR-2026-002",
          title: "Bổ sung xi măng đổ sàn tầng 3",
          requesterMembershipId: "membership-khoa",
          requester: "Trần Anh Khoa",
          status: "submitted",
          submittedAt: "2026-11-22T09:15:00.000Z",
          lockVersion: 1,
          createdAt: "2026-11-22T09:15:00.000Z",
          lines: [
            {
              materialId: "VT-002",
              sku: "XM-HOLCIM",
              name: "Xi măng Holcim đa dụng",
              quantity: 450,
              unit: "Bao 50kg",
            },
          ],
          history: [
            {
              action: "Tạo yêu cầu",
              actorMembershipId: "membership-khoa",
              occurredAt: "2026-11-22T09:15:00.000Z",
              result: "success",
            },
            {
              action: "Gửi duyệt yêu cầu",
              actorMembershipId: "membership-khoa",
              occurredAt: "2026-11-22T09:20:00.000Z",
              result: "success",
            },
          ],
        },
        {
          id: "PR-2026-003",
          businessRecordId: "PR-2026-003",
          title: "Mua phụ kiện ống nước tòa B",
          requesterMembershipId: "membership-tuan",
          requester: "Phạm Minh Tuấn",
          approverMembershipId: "membership-approver",
          status: "approved",
          submittedAt: "2026-11-24T10:00:00.000Z",
          decidedAt: "2026-11-24T14:30:00.000Z",
          lockVersion: 2,
          createdAt: "2026-11-24T10:00:00.000Z",
          lines: [
            {
              materialId: "VT-003",
              sku: "ONG-PVC-90",
              name: "Ống nhựa PVC D90 Bình Minh",
              quantity: 80,
              unit: "Cây 4m",
            },
            {
              materialId: "VT-005",
              sku: "CAT-XAY-TO",
              name: "Cát xây tô sàng lọc",
              quantity: 50,
              unit: "m³",
            },
            {
              materialId: "VT-006",
              sku: "GACH-4LO",
              name: "Gạch Tuynel 4 lỗ 8x8x18",
              quantity: 5000,
              unit: "Viên",
            },
          ],
          history: [
            {
              action: "Tạo yêu cầu",
              actorMembershipId: "membership-tuan",
              occurredAt: "2026-11-24T10:00:00.000Z",
              result: "success",
            },
            {
              action: "Gửi duyệt yêu cầu",
              actorMembershipId: "membership-tuan",
              occurredAt: "2026-11-24T10:15:00.000Z",
              result: "success",
            },
            {
              action: "Phê duyệt yêu cầu",
              actorMembershipId: "membership-approver",
              occurredAt: "2026-11-24T14:30:00.000Z",
              result: "success",
            },
          ],
        },
        {
          id: "PR-2026-004",
          businessRecordId: "PR-2026-004",
          title: "Sơn nước đợt hoàn thiện",
          requesterMembershipId: "membership-yen",
          requester: "Lê Hoàng Yến",
          approverMembershipId: "membership-approver",
          status: "rejected",
          rejectionReason: "Vượt ngân sách dự kiến quý 4/2026 của phòng ban",
          rejection_reason: "Vượt ngân sách dự kiến quý 4/2026 của phòng ban",
          submittedAt: "2026-11-25T11:20:00.000Z",
          decidedAt: "2026-11-25T16:00:00.000Z",
          lockVersion: 2,
          createdAt: "2026-11-25T11:20:00.000Z",
          lines: [
            {
              materialId: "VT-004",
              sku: "SON-MAXILITE",
              name: "Sơn ngoại thất Maxilite",
              quantity: 35,
              unit: "Thùng 18L",
            },
          ],
          history: [
            {
              action: "Tạo yêu cầu",
              actorMembershipId: "membership-yen",
              occurredAt: "2026-11-25T11:20:00.000Z",
              result: "success",
            },
            {
              action: "Gửi duyệt yêu cầu",
              actorMembershipId: "membership-yen",
              occurredAt: "2026-11-25T11:30:00.000Z",
              result: "success",
            },
            {
              action: "Từ chối yêu cầu",
              actorMembershipId: "membership-approver",
              occurredAt: "2026-11-25T16:00:00.000Z",
              result: "success",
            },
          ],
        },
        {
          id: "PR-2026-005",
          businessRecordId: "PR-2026-005",
          title: "Cát xây tô hoàn thiện tháp C",
          requesterMembershipId: "membership-bao",
          requester: "Đỗ Gia Bảo",
          status: "submitted",
          submittedAt: "2026-11-26T08:45:00.000Z",
          lockVersion: 1,
          createdAt: "2026-11-26T08:45:00.000Z",
          lines: [
            {
              materialId: "VT-005",
              sku: "CAT-XAY-TO",
              name: "Cát xây tô sàng lọc",
              quantity: 200,
              unit: "m³",
            },
          ],
          history: [
            {
              action: "Tạo yêu cầu",
              actorMembershipId: "membership-bao",
              occurredAt: "2026-11-26T08:45:00.000Z",
              result: "success",
            },
            {
              action: "Gửi duyệt yêu cầu",
              actorMembershipId: "membership-bao",
              occurredAt: "2026-11-26T09:00:00.000Z",
              result: "success",
            },
          ],
        },
      ],
      stock: [
        { id: "STK-01", warehouse: "Kho Tổng Tân Bình", materialId: "VT-001", materialName: "Thép hình H150x150", quantity: 80, reserved: 20 },
        { id: "STK-02", warehouse: "Kho Cảng Cát Lái", materialId: "VT-001", materialName: "Thép hình H150x150", quantity: 40, reserved: 0 },
        { id: "STK-03", warehouse: "Kho Tổng Tân Bình", materialId: "VT-002", materialName: "Xi măng Holcim", quantity: 300, reserved: 50 },
        { id: "STK-04", warehouse: "Kho Dự Án Q9", materialId: "VT-002", materialName: "Xi măng Holcim", quantity: 150, reserved: 0 },
        { id: "STK-05", warehouse: "Kho Tổng Tân Bình", materialId: "VT-003", materialName: "Ống nhựa PVC D90", quantity: 80, reserved: 15 },
      ],
      receipts: [
        {
          id: "RC-101",
          invoiceNumber: "HD-8842",
          purchaseRequestId: "PR-2026-003",
          supplier: "Công ty TNHH Thép Việt",
          receivedByMembershipId: "membership-dung",
          approvedByMembershipId: "membership-approver",
          receivedAt: "2026-11-18",
          createdAt: "2026-11-18T10:00:00.000Z",
          status: "completed",
        },
        {
          id: "RC-102",
          invoiceNumber: "HD-9120",
          purchaseRequestId: "PR-2026-003",
          supplier: "Xi măng Holcim VN",
          receivedByMembershipId: "membership-dung",
          approvedByMembershipId: "membership-approver",
          receivedAt: "2026-11-21",
          createdAt: "2026-11-21T11:00:00.000Z",
          status: "completed",
        },
        {
          id: "RC-103",
          invoiceNumber: "HD-9501",
          purchaseRequestId: "PR-2026-003",
          supplier: "Nhựa Bình Minh",
          receivedByMembershipId: "membership-dung",
          approvedByMembershipId: "membership-approver",
          receivedAt: "2026-11-23",
          createdAt: "2026-11-23T14:00:00.000Z",
          status: "draft",
        },
      ],
      customers: [
        {
          id: "KH-001",
          customerCode: "HOAPHAT",
          code: "HOAPHAT",
          name: "Tập đoàn Hòa Phát",
          industry: "Sản xuất & Bất động sản",
          contactPerson: "Trần Đình Long",
          phone: "024.3984.xxxx",
          status: "active",
          lockVersion: 1,
          createdAt: "2026-11-15T08:00:00.000Z",
          created_at: "2026-11-15T08:00:00.000Z",
        },
        {
          id: "KH-002",
          customerCode: "NAMLONG",
          code: "NAMLONG",
          name: "Công ty Cổ phần Đầu tư Nam Long",
          industry: "Bất động sản dân dụng",
          contactPerson: "Nguyễn Xuân Quang",
          phone: "028.5416.xxxx",
          status: "active",
          lockVersion: 1,
          createdAt: "2026-11-16T08:00:00.000Z",
          created_at: "2026-11-16T08:00:00.000Z",
        },
        {
          id: "KH-003",
          customerCode: "DATXANH",
          code: "DATXANH",
          name: "Đất Xanh Group",
          industry: "Xây dựng & Môi giới",
          contactPerson: "Lương Trí Thìn",
          phone: "028.6258.xxxx",
          status: "active",
          lockVersion: 1,
          createdAt: "2026-11-17T08:00:00.000Z",
          created_at: "2026-11-17T08:00:00.000Z",
        },
        {
          id: "KH-004",
          customerCode: "VINACONEX",
          code: "VINACONEX",
          name: "Tổng công ty CP VINACONEX",
          industry: "Hạ tầng giao thông",
          contactPerson: "Đào Ngọc Thanh",
          phone: "024.6284.xxxx",
          status: "lead",
          lockVersion: 1,
          createdAt: "2026-11-18T08:00:00.000Z",
          created_at: "2026-11-18T08:00:00.000Z",
        },
        {
          id: "KH-005",
          customerCode: "COTECCONS",
          code: "COTECCONS",
          name: "Coteccons Construction",
          industry: "Tổng thầu thi công",
          contactPerson: "Bolat Duisenov",
          phone: "028.3514.xxxx",
          status: "active",
          lockVersion: 1,
          createdAt: "2026-11-19T08:00:00.000Z",
          created_at: "2026-11-19T08:00:00.000Z",
        },
      ],
      contacts: [
        {
          id: "CT-001",
          name: "Trần Đình Long",
          customerId: "KH-001",
          customer_id: "KH-001",
          role: "Chủ tịch HĐQT",
          email: "long.td@hoaphat.example.com",
          phone: "0903.111.xxx",
          createdAt: "2026-11-16T10:00:00.000Z",
          created_at: "2026-11-16T10:00:00.000Z",
        },
        {
          id: "CT-002",
          name: "Nguyễn Cảnh Triều",
          customerId: "KH-001",
          customer_id: "KH-001",
          role: "Giám đốc Vật tư",
          email: "trieu.nc@hoaphat.example.com",
          phone: "0903.222.xxx",
          createdAt: "2026-11-17T11:00:00.000Z",
          created_at: "2026-11-17T11:00:00.000Z",
        },
        {
          id: "CT-003",
          name: "Lê Thị Bích",
          customerId: "KH-002",
          customer_id: "KH-002",
          role: "Giám đốc Dự án",
          email: "bich.le@namlong.example.com",
          phone: "0918.222.xxx",
          createdAt: "2026-11-18T09:30:00.000Z",
          created_at: "2026-11-18T09:30:00.000Z",
        },
        {
          id: "CT-004",
          name: "Võ Quang Huy",
          customerId: "KH-003",
          customer_id: "KH-003",
          role: "Chuyên viên Đấu thầu",
          email: "huy.vq@datxanh.example.com",
          phone: "0982.333.xxx",
          createdAt: "2026-11-19T14:15:00.000Z",
          created_at: "2026-11-19T14:15:00.000Z",
        },
        {
          id: "CT-005",
          name: "Đào Ngọc Thanh",
          customerId: "KH-004",
          customer_id: "KH-004",
          role: "Phó Tổng Giám đốc",
          email: "thanh.dn@vinaconex.example.com",
          phone: "0904.555.xxx",
          createdAt: "2026-11-20T16:00:00.000Z",
          created_at: "2026-11-20T16:00:00.000Z",
        },
      ],
      opportunities: [
        {
          id: "OPP-001",
          title: "Cung cấp VLXD Giai đoạn 2 DA Akari City",
          name: "Cung cấp VLXD Giai đoạn 2 DA Akari City",
          customerId: "KH-002",
          customer_id: "KH-002",
          customerName: "Nam Long",
          stage: "new",
          value: 450000000,
          probability: 25,
          lockVersion: 1,
          lock_version: 1,
          createdAt: "2026-11-20T08:00:00.000Z",
          created_at: "2026-11-20T08:00:00.000Z",
          history: [],
        },
        {
          id: "OPP-002",
          title: "Hợp đồng khung thép kết cấu 2027",
          name: "Hợp đồng khung thép kết cấu 2027",
          customerId: "KH-001",
          customer_id: "KH-001",
          customerName: "Hòa Phát",
          stage: "qualified",
          value: 1200000000,
          probability: 50,
          lockVersion: 2,
          lock_version: 2,
          createdAt: "2026-11-18T10:00:00.000Z",
          created_at: "2026-11-18T10:00:00.000Z",
          history: [
            {
              from_stage: "new",
              to_stage: "qualified",
              opportunity_lock_version: 1,
              created_at: "2026-11-19T09:00:00.000Z",
            },
          ],
        },
        {
          id: "OPP-003",
          title: "Vật tư hoàn thiện tháp Aqua 1",
          name: "Vật tư hoàn thiện tháp Aqua 1",
          customerId: "KH-003",
          customer_id: "KH-003",
          customerName: "Đất Xanh",
          stage: "proposal",
          value: 380000000,
          probability: 75,
          lockVersion: 3,
          lock_version: 3,
          createdAt: "2026-11-15T14:00:00.000Z",
          created_at: "2026-11-15T14:00:00.000Z",
          history: [
            {
              from_stage: "new",
              to_stage: "qualified",
              opportunity_lock_version: 1,
              created_at: "2026-11-16T10:00:00.000Z",
            },
            {
              from_stage: "qualified",
              to_stage: "proposal",
              opportunity_lock_version: 2,
              created_at: "2026-11-18T11:00:00.000Z",
            },
          ],
        },
        {
          id: "OPP-004",
          title: "Gói thầu cơ điện MEP gói 5",
          name: "Gói thầu cơ điện MEP gói 5",
          customerId: "KH-005",
          customer_id: "KH-005",
          customerName: "Coteccons",
          stage: "won",
          value: 290000000,
          probability: 100,
          lockVersion: 4,
          lock_version: 4,
          createdAt: "2026-11-10T09:00:00.000Z",
          created_at: "2026-11-10T09:00:00.000Z",
          history: [
            {
              from_stage: "new",
              to_stage: "qualified",
              opportunity_lock_version: 1,
              created_at: "2026-11-11T09:00:00.000Z",
            },
            {
              from_stage: "qualified",
              to_stage: "proposal",
              opportunity_lock_version: 2,
              created_at: "2026-11-13T10:00:00.000Z",
            },
            {
              from_stage: "proposal",
              to_stage: "won",
              opportunity_lock_version: 3,
              created_at: "2026-11-15T15:00:00.000Z",
            },
          ],
        },
        {
          id: "OPP-005",
          title: "Cung cấp ống và phụ kiện thoát nước DA Meyhomes",
          name: "Cung cấp ống và phụ kiện thoát nước DA Meyhomes",
          customerId: "KH-004",
          customer_id: "KH-004",
          customerName: "VINACONEX",
          stage: "new",
          value: 150000000,
          probability: 25,
          lockVersion: 1,
          lock_version: 1,
          createdAt: "2026-11-21T08:00:00.000Z",
          created_at: "2026-11-21T08:00:00.000Z",
          history: [],
        },
      ],
      workflow_tasks: [
        {
          id: "TSK-001",
          taskId: "TSK-001",
          businessRecordId: "PR-2026-002",
          purchaseRequestId: "PR-2026-002",
          roleCode: "purchasing_manager",
          requestStatus: "submitted",
          dueAt: "2026-12-05T17:00:00.000Z",
          lockVersion: 1,
          title: "Phê duyệt yêu cầu mua: Bổ sung xi măng đổ sàn tầng 3",
        },
        {
          id: "TSK-002",
          taskId: "TSK-002",
          businessRecordId: "PR-2026-005",
          purchaseRequestId: "PR-2026-005",
          roleCode: "purchasing_manager",
          requestStatus: "submitted",
          dueAt: "2026-11-28T17:00:00.000Z",
          lockVersion: 1,
          title: "Phê duyệt yêu cầu mua: Cát xây tô hoàn thiện tháp C",
        },
      ],
    };
    this.saveToStorage();
  }

  public async list(resource: string, query?: DataSourceQuery): Promise<DataSourceListResult> {
    const rawList = this.data[resource] || [];
    let list = [...rawList];

    // 1. Filter by status (tab filter)
    if (query?.status) {
      const targetStatus = query.status.trim().toLowerCase();
      list = list.filter((it) => {
        const s = String(it.status || it.stage || it.requestStatus || "").trim().toLowerCase();
        return s === targetStatus;
      });
    }

    // 2. Filter by parentId (e.g. contacts of a customer)
    if (query?.parentId) {
      const pId = String(query.parentId).trim();
      list = list.filter((it) => {
        const itemPid = String(it.customerId || it.customer_id || it.parentId || "").trim();
        return itemPid === pId;
      });
    }

    // 3. Filter by materialId (e.g. stock of a material)
    if (query?.materialId) {
      const mId = String(query.materialId).trim();
      list = list.filter((it) => {
        const itemMid = String(it.materialId || it.material_id || "").trim();
        return itemMid === mId;
      });
    }

    const limit = Math.min(Math.max(query?.limit ?? 20, 1), 100);
    const offset = decodeCursor(query?.cursor);

    const items = list.slice(offset, offset + limit);
    const nextOffset = offset + limit;
    const nextCursor = nextOffset < list.length ? encodeCursor(nextOffset) : undefined;

    return {
      items,
      nextCursor,
    };
  }

  public async get(
    resource: string,
    id: string,
    options?: { parentId?: string; featureId?: string }
  ): Promise<Record<string, unknown> | null> {
    void options;
    const list = this.data[resource] || [];
    const item = list.find(
      (it) =>
        it.id === id ||
        it.businessRecordId === id ||
        it.business_record_id === id ||
        it.code === id ||
        it.sku === id
    );
    return item ? { ...item } : null;
  }

  public async submit(
    resource: string,
    action: string,
    payload: Record<string, unknown>,
    options?: DataSourceSubmitOptions
  ): Promise<DataSourceOperationResult> {
    if (this.currentRole) {
      if (
        (resource === "receipts" || resource === "inventory") &&
        (action === "create" || action === "receive")
      ) {
        const allowed = hasPermission(this.currentRole, {
          featureId: "erp.inventory",
          resource: "receipts",
          action: "receive",
        });
        if (!allowed) {
          return {
            success: false,
            status: 403,
            code: "FORBIDDEN",
            message: "Bạn không có quyền nhập kho vật tư.",
          };
        }
      }
      if (
        (resource === "requests" || resource === "purchase-requests" || resource === "purchase_requests") &&
        action === "create"
      ) {
        const allowed = hasPermission(this.currentRole, {
          featureId: "erp.purchase_requests",
          resource: "requests",
          action: "create",
        });
        if (!allowed) {
          return {
            success: false,
            status: 403,
            code: "FORBIDDEN",
            message: "Bạn không có quyền tạo yêu cầu mua.",
          };
        }
      }
    }

    if (!this.data[resource]) {
      this.data[resource] = [];
    }

    const prefix = resource.slice(0, 3).toUpperCase();
    const id = `${prefix}-${Math.floor(1000 + Math.random() * 9000)}`;
    const nowIso = new Date().toISOString();

    const newRecord: SyntheticRecord = {
      id,
      ...payload,
      createdAt: nowIso,
      created_at: nowIso,
      lockVersion: 1,
      lock_version: 1,
      status: payload.status || (resource === "requests" ? "draft" : "pending"),
    };

    // Customer ID binding for contacts
    if (resource === "contacts") {
      const parentCustId = options?.parentId || (payload.customerId as string) || (payload.customer_id as string);
      if (parentCustId) {
        newRecord.customerId = parentCustId;
        newRecord.customer_id = parentCustId;
      }
    }

    // Purchase request standard fields
    if (resource === "requests") {
      newRecord.businessRecordId = payload.businessRecordId || id;
      newRecord.business_record_id = newRecord.businessRecordId;
      newRecord.requesterMembershipId =
        payload.requesterMembershipId || this.currentMembershipId || "Bạn";
      newRecord.lines = Array.isArray(payload.lines) ? payload.lines : [];
      newRecord.history = [
        {
          action: "Tạo yêu cầu",
          actorMembershipId: this.currentMembershipId || "Bạn",
          occurredAt: nowIso,
          result: "success",
        },
      ];
    }

    // Insert at front
    this.data[resource].unshift(newRecord);
    this.saveToStorage();

    const RESOURCE_NAMES: Record<string, string> = {
      requests: "yêu cầu mua",
      materials: "vật tư",
      customers: "khách hàng",
      contacts: "người liên hệ",
      opportunities: "cơ hội bán hàng",
      receipts: "phiếu nhập kho",
      stock: "tồn kho",
    };
    const viResource = RESOURCE_NAMES[resource] || resource;
    return {
      success: true,
      id,
      message: `Đã tạo ${viResource} mới thành công (${newRecord.businessRecordId || id}).`,
      data: newRecord,
    };
  }

  public async runAction(
    resource: string,
    action: string,
    payload?: Record<string, unknown>,
    options?: DataSourceActionOptions
  ): Promise<DataSourceOperationResult> {
    const list = this.data[resource] || [];
    const targetId = (payload?.id as string | undefined) || (options as { id?: string })?.id;

    if (targetId) {
      const record = list.find(
        (r) =>
          r.id === targetId ||
          r.businessRecordId === targetId ||
          r.business_record_id === targetId
      );

      if (record) {
        const nowIso = new Date().toISOString();
        if (!Array.isArray(record.history)) {
          record.history = [];
        }

        // ERP Request submit
        if (action === "submit") {
          if (this.currentRole) {
            const allowed = hasPermission(this.currentRole, {
              featureId: "erp.purchase_requests",
              resource: "requests",
              action: "submit",
            });
            if (!allowed) {
              return {
                success: false,
                status: 403,
                code: "FORBIDDEN",
                message: "Bạn không có quyền gửi duyệt yêu cầu mua.",
              };
            }
            if (!this.isSelfRecord(record)) {
              return {
                success: false,
                status: 403,
                code: "FORBIDDEN",
                message: "Chỉ người tạo yêu cầu mới có thể gửi duyệt.",
              };
            }
          }
          if (String(record.status || "").toLowerCase() !== "draft") {
            return {
              success: false,
              status: 409,
              code: "INVALID_STATE",
              message: "Chỉ có thể gửi duyệt yêu cầu ở trạng thái Nháp.",
            };
          }
          record.status = "submitted";
          record.submittedAt = nowIso;
          (record.history as Record<string, unknown>[]).unshift({
            action: "Gửi duyệt yêu cầu",
            actorMembershipId: this.currentMembershipId || "Bạn",
            occurredAt: nowIso,
            result: "success",
          });
          this.saveToStorage();
          return { success: true, message: `Yêu cầu ${targetId} đã được gửi duyệt thành công.`, data: record };
        }

        // ERP Request approve
        if (action === "approve") {
          if (this.currentRole) {
            const allowed = hasPermission(this.currentRole, {
              featureId: "erp.purchase_requests",
              resource: "requests",
              action: "approve",
            });
            if (!allowed) {
              return {
                success: false,
                status: 403,
                code: "FORBIDDEN",
                message: "Bạn không có quyền phê duyệt yêu cầu mua này.",
              };
            }
            if (this.isSelfRecord(record)) {
              return {
                success: false,
                status: 403,
                code: "FORBIDDEN",
                message: "Người tạo không thể tự phê duyệt yêu cầu của mình.",
              };
            }
          }
          record.status = "approved";
          record.decidedAt = nowIso;
          record.approverMembershipId = this.currentMembershipId || "membership-approver";
          const prevVer = Number(record.lockVersion ?? record.lock_version ?? 1);
          record.lockVersion = prevVer + 1;
          record.lock_version = record.lockVersion;
          (record.history as Record<string, unknown>[]).unshift({
            action: "Phê duyệt yêu cầu",
            actorMembershipId: this.currentMembershipId || "membership-approver",
            occurredAt: nowIso,
            result: "success",
          });
          this.saveToStorage();
          return { success: true, message: `Yêu cầu ${targetId} đã được phê duyệt thành công.`, data: record };
        }

        // ERP Request reject
        if (action === "reject") {
          if (this.currentRole) {
            const allowed = hasPermission(this.currentRole, {
              featureId: "erp.purchase_requests",
              resource: "requests",
              action: "reject",
            });
            if (!allowed) {
              return {
                success: false,
                status: 403,
                code: "FORBIDDEN",
                message: "Bạn không có quyền từ chối yêu cầu mua này.",
              };
            }
            if (this.isSelfRecord(record)) {
              return {
                success: false,
                status: 403,
                code: "FORBIDDEN",
                message: "Người tạo không thể tự từ chối yêu cầu của mình.",
              };
            }
          }
          const rawReason = String(payload?.reason ?? options?.reason ?? "").trim();
          if (this.currentRole && !rawReason) {
            return {
              success: false,
              status: 400,
              code: "VALIDATION_ERROR",
              message: "Vui lòng nhập lý do từ chối yêu cầu.",
            };
          }
          record.status = "rejected";
          record.decidedAt = nowIso;
          record.approverMembershipId = this.currentMembershipId || "membership-approver";
          const reason = rawReason || "Vượt ngân sách dự kiến của phòng ban";
          record.rejectionReason = reason;
          record.rejection_reason = reason;
          const prevVer = Number(record.lockVersion ?? record.lock_version ?? 1);
          record.lockVersion = prevVer + 1;
          record.lock_version = record.lockVersion;
          (record.history as Record<string, unknown>[]).unshift({
            action: "Từ chối yêu cầu",
            actorMembershipId: this.currentMembershipId || "membership-approver",
            occurredAt: nowIso,
            result: "success",
          });
          this.saveToStorage();
          return { success: true, message: `Yêu cầu ${targetId} đã bị từ chối.`, data: record };
        }

        // ERP Request history
        if (action === "history") {
          return {
            success: true,
            data: { items: record.history || [] },
          };
        }

        // ERP Material update_note
        if (action === "update_note") {
          record.note = payload?.note;
          const prevVer = Number(record.lockVersion ?? record.lock_version ?? 1);
          record.lockVersion = prevVer + 1;
          record.lock_version = record.lockVersion;
          record.updatedAt = nowIso;
          this.saveToStorage();
          return { success: true, message: "Đã cập nhật ghi chú vật tư thành công.", data: record };
        }

        // CRM Opportunity advance
        if (action === "advance") {
          const currentStage = String(record.stage || "new");
          if (currentStage === "won") {
            return {
              success: false,
              message: "Cơ hội đã ở giai đoạn cuối (Thắng), không thể chuyển tiếp.",
            };
          }

          const nextStage = getNextStage(currentStage) || "won";
          const prevVer = Number(record.lockVersion ?? record.lock_version ?? 1);
          const nextVer = prevVer + 1;

          record.stage = nextStage;
          record.lockVersion = nextVer;
          record.lock_version = nextVer;

          (record.history as Record<string, unknown>[]).unshift({
            from_stage: currentStage,
            to_stage: nextStage,
            opportunity_lock_version: prevVer,
            created_at: nowIso,
          });
          this.saveToStorage();

          return {
            success: true,
            message: `Cơ hội ${targetId} đã chuyển sang bước "${STAGE_LABELS[nextStage] || nextStage}".`,
            data: record,
          };
        }
      }
    }

    if (action === "approve") {
      if (this.currentRole) {
        const allowed = hasPermission(this.currentRole, {
          featureId: "erp.purchase_requests",
          resource: "requests",
          action: "approve",
        });
        if (!allowed) {
          return {
            success: false,
            status: 403,
            code: "FORBIDDEN",
            message: "Bạn không có quyền phê duyệt yêu cầu mua này.",
          };
        }
      }
      const firstPending = list.find((r) => r.status === "pending" || r.status === "submitted");
      if (firstPending) {
        firstPending.status = "approved";
        this.saveToStorage();
        return { success: true, message: `Đã phê duyệt yêu cầu chờ duyệt đầu tiên (${firstPending.id}) thành công.` };
      }
      return { success: true, message: "Không có yêu cầu nào đang chờ duyệt." };
    }

    if (action === "receive") {
      if (this.currentRole) {
        const allowed = hasPermission(this.currentRole, {
          featureId: "erp.inventory",
          resource: "receipts",
          action: "receive",
        });
        if (!allowed) {
          return {
            success: false,
            status: 403,
            code: "FORBIDDEN",
            message: "Bạn không có quyền nhập kho vật tư.",
          };
        }
      }
    }

    return {
      success: true,
      message: `Đã thực thi hành động "${action}" trên "${resource}" thành công (Mô phỏng).`,
    };
  }
}
