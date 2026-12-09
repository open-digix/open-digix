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
  CatalogAction,
  CatalogFeature,
  CatalogPreset,
} from './catalog.types';
import { attendanceRuntimeEnabled } from '../attendance/attendance.integration-gate';

const action = (
  featureId: string,
  resource: string,
  actionName: string,
): CatalogAction => ({
  resource,
  action: actionName,
  permission: `${featureId}.${resource}.${actionName}`,
});

const feature = (value: Omit<CatalogFeature, 'permissions'>): CatalogFeature =>
  Object.freeze({
    ...value,
    permissions: [
      ...new Set(value.actions.map(({ permission }) => permission)),
    ],
  });

export const CATALOG_FEATURES = Object.freeze([
  feature({
    id: 'erp.materials',
    version: 1,
    domain: 'erp',
    resources: ['materials'],
    actions: [
      action('erp.materials', 'materials', 'create'),
      action('erp.materials', 'materials', 'read'),
      action('erp.materials', 'materials', 'update_note'),
      // Soft-delete only; there is no hard-delete (Decision 2).
      action('erp.materials', 'materials', 'delete'),
      action('erp.materials', 'materials', 'restore'),
    ],
    dependencies: [],
    components: [
      'form',
      'table',
      'detail',
      'metric',
      'action',
      'context_assistant',
    ],
    status: 'supported',
  }),
  feature({
    id: 'erp.purchase_requests',
    version: 1,
    domain: 'erp',
    resources: ['requests'],
    actions: [
      action('erp.purchase_requests', 'requests', 'create'),
      action('erp.purchase_requests', 'requests', 'read'),
      action('erp.purchase_requests', 'requests', 'submit'),
      action('erp.purchase_requests', 'requests', 'approve'),
      action('erp.purchase_requests', 'requests', 'reject'),
    ],
    dependencies: ['erp.materials'],
    components: [
      'form',
      'table',
      'detail',
      'metric',
      'action',
      'my_tasks',
      'process_guard',
      'context_assistant',
    ],
    status: 'supported',
  }),
  feature({
    id: 'erp.inventory',
    version: 1,
    domain: 'erp',
    resources: ['receipts', 'stock'],
    actions: [
      action('erp.inventory', 'receipts', 'receive'),
      action('erp.inventory', 'receipts', 'read'),
      action('erp.inventory', 'stock', 'read'),
    ],
    dependencies: ['erp.materials'],
    components: ['table', 'detail', 'metric', 'action', 'context_assistant'],
    status: 'supported',
  }),
  feature({
    id: 'crm.customers',
    version: 1,
    domain: 'crm',
    resources: ['customers', 'contacts'],
    actions: [
      action('crm.customers', 'customers', 'create'),
      action('crm.customers', 'customers', 'read'),
      // Soft-delete only; there is no hard-delete (Decision 2).
      action('crm.customers', 'customers', 'delete'),
      action('crm.customers', 'customers', 'restore'),
      action('crm.customers', 'contacts', 'create_contact'),
      action('crm.customers', 'contacts', 'read'),
    ],
    dependencies: [],
    components: [
      'form',
      'table',
      'detail',
      'metric',
      'action',
      'context_assistant',
    ],
    status: 'supported',
  }),
  feature({
    id: 'crm.opportunities',
    version: 1,
    domain: 'crm',
    resources: ['opportunities'],
    actions: [
      action('crm.opportunities', 'opportunities', 'create'),
      action('crm.opportunities', 'opportunities', 'read'),
      action('crm.opportunities', 'opportunities', 'advance'),
    ],
    dependencies: ['crm.customers'],
    components: [
      'form',
      'table',
      'detail',
      'metric',
      'action',
      'my_tasks',
      'process_guard',
      'context_assistant',
    ],
    status: 'supported',
  }),
  feature({
    id: 'hr.employees',
    version: 1,
    domain: 'hr',
    resources: ['employees'],
    actions: [
      action('hr.employees', 'employees', 'create'),
      action('hr.employees', 'employees', 'read'),
      action('hr.employees', 'employees', 'update'),
      action('hr.employees', 'employees', 'delete'),
      action('hr.employees', 'employees', 'link_account'),
    ],
    dependencies: [],
    components: ['form', 'table', 'detail', 'action', 'context_assistant'],
    status: 'supported',
  }),
  ...(attendanceRuntimeEnabled()
    ? [
        feature({
          id: 'hr.attendance',
          version: 1,
          domain: 'hr',
          resources: [
            'shifts',
            'assignments',
            'calendar',
            'events',
            'requests',
            'periods',
          ],
          actions: [
            action('hr.attendance', 'shifts', 'create'),
            action('hr.attendance', 'shifts', 'read'),
            action('hr.attendance', 'assignments', 'create'),
            action('hr.attendance', 'assignments', 'read'),
            // Lịch ca theo ngày (#302): phải có trong catalog thì Builder mới cấp được.
            action('hr.attendance', 'assignments', 'read_self'),
            action('hr.attendance', 'assignments', 'read_team'),
            action('hr.attendance', 'assignments', 'change'),
            action('hr.attendance', 'calendar', 'manage'),
            action('hr.attendance', 'events', 'record_self'),
            action('hr.attendance', 'events', 'read_self'),
            action('hr.attendance', 'events', 'read'),
            action('hr.attendance', 'requests', 'create_self'),
            action('hr.attendance', 'requests', 'read'),
            action('hr.attendance', 'requests', 'submit'),
            action('hr.attendance', 'requests', 'approve'),
            action('hr.attendance', 'requests', 'reject'),
            action('hr.attendance', 'periods', 'create'),
            action('hr.attendance', 'periods', 'read'),
            action('hr.attendance', 'periods', 'review'),
            action('hr.attendance', 'periods', 'confirm'),
            action('hr.attendance', 'periods', 'reconcile'),
          ],
          dependencies: ['hr.employees'],
          components: [
            'table',
            'detail',
            'action',
            'my_tasks',
            'context_assistant',
          ],
          status: 'supported',
        }),
      ]
    : []),
  feature({
    id: 'hr.payroll',
    version: 1,
    domain: 'hr',
    resources: ['rules', 'periods', 'inputs', 'runs', 'payslips'],
    actions: [
      action('hr.payroll', 'rules', 'read'),
      action('hr.payroll', 'rules', 'create'),
      action('hr.payroll', 'rules', 'approve'),
      action('hr.payroll', 'periods', 'read'),
      action('hr.payroll', 'periods', 'create'),
      action('hr.payroll', 'inputs', 'read'),
      action('hr.payroll', 'inputs', 'import'),
      action('hr.payroll', 'runs', 'read'),
      action('hr.payroll', 'runs', 'compute'),
      action('hr.payroll', 'runs', 'submit'),
      action('hr.payroll', 'runs', 'approve'),
      action('hr.payroll', 'runs', 'reject'),
      action('hr.payroll', 'payslips', 'read'),
    ],
    dependencies: [],
    components: ['form', 'table', 'detail', 'action', 'context_assistant'],
    status: 'supported',
  }),
] satisfies readonly CatalogFeature[]);

export const CATALOG_PRESETS = Object.freeze([
  {
    id: 'erp',
    version: 1,
    suggestedFeatures: [
      'erp.materials',
      'erp.purchase_requests',
      'erp.inventory',
    ],
  },
  {
    id: 'crm',
    version: 1,
    suggestedFeatures: ['crm.customers', 'crm.opportunities'],
  },
  {
    id: 'hr',
    version: 1,
    suggestedFeatures: [
      'hr.employees',
      ...(attendanceRuntimeEnabled() ? ['hr.attendance'] : []),
      'hr.payroll',
    ],
  },
  {
    id: 'blank',
    version: 1,
    suggestedFeatures: [],
  },
] satisfies readonly CatalogPreset[]);
