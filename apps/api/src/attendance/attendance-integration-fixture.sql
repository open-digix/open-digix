-- Copyright 2026 DigiX Lab
--
-- Licensed under the Apache License, Version 2.0 (the "License");
-- you may not use this file except in compliance with the License.
-- You may obtain a copy of the License at
--
--     http://www.apache.org/licenses/LICENSE-2.0
--
-- Unless required by applicable law or agreed to in writing, software
-- distributed under the License is distributed on an "AS IS" BASIS,
-- WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
-- See the License for the specific language governing permissions and
-- limitations under the License.

-- Synthetic fixture for the isolated Compose integration project only.
-- Run only against digix_attendance_integration after demo-users has seeded
-- the attendance_integration tenant and its three test identities.
\set ON_ERROR_STOP on

WITH tenant AS (
  SELECT id FROM tenants WHERE slug = 'attendance_integration'
), admin AS (
  SELECT m.id
  FROM tenant_memberships m
  JOIN identity_users u ON u.id = m.user_id
  JOIN tenant ON tenant.id = m.tenant_id
  WHERE u.email = 'attendance.admin@example.test'
)
INSERT INTO applications (id, tenant_id, app_key, name, status)
SELECT 'a1000000-0000-4000-8000-000000000001', tenant.id,
       'employee-integration', 'Synthetic Employee', 'active'
FROM tenant
ON CONFLICT (id) DO NOTHING;

WITH tenant AS (
  SELECT id FROM tenants WHERE slug = 'attendance_integration'
)
INSERT INTO applications (id, tenant_id, app_key, name, status)
SELECT 'a1000000-0000-4000-8000-000000000002', tenant.id,
       'attendance-integration', 'Synthetic Attendance', 'active'
FROM tenant
ON CONFLICT (id) DO NOTHING;

WITH tenant AS (
  SELECT id FROM tenants WHERE slug = 'attendance_integration'
), admin AS (
  SELECT m.id
  FROM tenant_memberships m
  JOIN identity_users u ON u.id = m.user_id
  JOIN tenant ON tenant.id = m.tenant_id
  WHERE u.email = 'attendance.admin@example.test'
)
INSERT INTO application_versions
  (id, tenant_id, application_id, version, schema_version, status,
   definition, definition_checksum, created_by_membership_id,
   published_by_membership_id, published_at, pinned_catalog_version)
SELECT 'a1000000-0000-4000-8000-000000000011', tenant.id,
       'a1000000-0000-4000-8000-000000000001', 1, '2.5', 'published',
       '{"schemaVersion":"2.5","appId":"a1000000-0000-4000-8000-000000000001","version":1,"name":"Synthetic Employee","features":[{"id":"hr.employees","version":1}],"roles":[{"id":"publisher","permissions":["hr.employees.employees.create","hr.employees.employees.read","hr.employees.employees.update"]}],"pages":[]}'::jsonb,
       repeat('a', 64), admin.id, admin.id, now(), '2026-11-demo-1'
FROM tenant CROSS JOIN admin
ON CONFLICT (tenant_id, application_id, version) DO NOTHING;

WITH tenant AS (
  SELECT id FROM tenants WHERE slug = 'attendance_integration'
), admin AS (
  SELECT m.id
  FROM tenant_memberships m
  JOIN identity_users u ON u.id = m.user_id
  JOIN tenant ON tenant.id = m.tenant_id
  WHERE u.email = 'attendance.admin@example.test'
)
INSERT INTO application_versions
  (id, tenant_id, application_id, version, schema_version, status,
   definition, definition_checksum, created_by_membership_id,
   published_by_membership_id, published_at, pinned_catalog_version)
SELECT 'a1000000-0000-4000-8000-000000000012', tenant.id,
       'a1000000-0000-4000-8000-000000000002', 1, '2.5', 'published',
       '{
          "schemaVersion":"2.5",
          "appId":"a1000000-0000-4000-8000-000000000002",
          "version":1,
          "name":"Synthetic Attendance",
          "features":[{"id":"hr.attendance","version":1}],
          "roles":[
            {"id":"employee","permissions":["hr.attendance.shifts.read","hr.attendance.assignments.read","hr.attendance.events.record_self","hr.attendance.events.read","hr.attendance.requests.create_self","hr.attendance.requests.read","hr.attendance.requests.submit","hr.attendance.periods.read"]},
            {"id":"approver","permissions":["hr.attendance.shifts.read","hr.attendance.assignments.read","hr.attendance.events.read","hr.attendance.requests.read","hr.attendance.requests.approve","hr.attendance.requests.reject","hr.attendance.periods.read"]},
            {"id":"attendance_manager","permissions":["hr.attendance.shifts.create","hr.attendance.shifts.read","hr.attendance.assignments.create","hr.attendance.assignments.read","hr.attendance.events.read","hr.attendance.requests.read","hr.attendance.periods.create","hr.attendance.periods.read","hr.attendance.periods.review","hr.attendance.periods.confirm","hr.attendance.periods.reconcile"]}
          ],
          "pages":[
            {"id":"overview","label":"Tổng quan","path":"overview","layout":"hpdi_overview","menuOrder":0,"visibleToRoles":["employee","approver","attendance_manager"],"components":[
              {"id":"attendance_inbox","type":"my_tasks","featureId":"hr.attendance","resource":"requests","zone":"H","label":"Hộp việc duyệt Chấm công","visibleToRoles":["approver"]},
              {"id":"attendance_events","type":"table","featureId":"hr.attendance","resource":"events","zone":"main","label":"Sự kiện chấm công","visibleToRoles":["employee","approver","attendance_manager"]},
              {"id":"attendance_shifts","type":"table","featureId":"hr.attendance","resource":"shifts","zone":"main","label":"Ca làm việc","visibleToRoles":["attendance_manager"]}
            ]}
          ]
        }'::jsonb,
       repeat('b', 64), admin.id, admin.id, now(), '2026-11-demo-1'
FROM tenant CROSS JOIN admin
ON CONFLICT (tenant_id, application_id, version)
DO UPDATE SET definition = EXCLUDED.definition;

WITH tenant AS (
  SELECT id FROM tenants WHERE slug = 'attendance_integration'
)
INSERT INTO application_roles (id, tenant_id, application_id, code, name)
SELECT roles.id, tenant.id, roles.application_id, roles.code, roles.name
FROM tenant
CROSS JOIN (VALUES
  ('b1000000-0000-4000-8000-000000000001'::uuid,
   'a1000000-0000-4000-8000-000000000001'::uuid, 'publisher', 'Employee publisher'),
  ('b1000000-0000-4000-8000-000000000002'::uuid,
   'a1000000-0000-4000-8000-000000000002'::uuid, 'employee', 'Employee'),
  ('b1000000-0000-4000-8000-000000000003'::uuid,
   'a1000000-0000-4000-8000-000000000002'::uuid, 'approver', 'Approver'),
  ('b1000000-0000-4000-8000-000000000004'::uuid,
   'a1000000-0000-4000-8000-000000000002'::uuid, 'attendance_manager', 'Attendance manager')
) AS roles(id, application_id, code, name)
ON CONFLICT (tenant_id, application_id, code) DO NOTHING;

WITH tenant AS (
  SELECT id FROM tenants WHERE slug = 'attendance_integration'
), grant_permissions AS (
  SELECT
    p.application_id,
    p.role_code,
    p.permission
  FROM (VALUES
    ('a1000000-0000-4000-8000-000000000001'::uuid, 'publisher', 'hr.employees.employees.create'),
    ('a1000000-0000-4000-8000-000000000001'::uuid, 'publisher', 'hr.employees.employees.read'),
    ('a1000000-0000-4000-8000-000000000001'::uuid, 'publisher', 'hr.employees.employees.update'),
    ('a1000000-0000-4000-8000-000000000002'::uuid, 'employee', 'hr.attendance.shifts.read'),
    ('a1000000-0000-4000-8000-000000000002'::uuid, 'employee', 'hr.attendance.assignments.read'),
    ('a1000000-0000-4000-8000-000000000002'::uuid, 'employee', 'hr.attendance.events.record_self'),
    ('a1000000-0000-4000-8000-000000000002'::uuid, 'employee', 'hr.attendance.events.read'),
    ('a1000000-0000-4000-8000-000000000002'::uuid, 'employee', 'hr.attendance.requests.create_self'),
    ('a1000000-0000-4000-8000-000000000002'::uuid, 'employee', 'hr.attendance.requests.read'),
    ('a1000000-0000-4000-8000-000000000002'::uuid, 'employee', 'hr.attendance.requests.submit'),
    ('a1000000-0000-4000-8000-000000000002'::uuid, 'employee', 'hr.attendance.periods.read'),
    ('a1000000-0000-4000-8000-000000000002'::uuid, 'approver', 'hr.attendance.shifts.read'),
    ('a1000000-0000-4000-8000-000000000002'::uuid, 'approver', 'hr.attendance.assignments.read'),
    ('a1000000-0000-4000-8000-000000000002'::uuid, 'approver', 'hr.attendance.events.read'),
    ('a1000000-0000-4000-8000-000000000002'::uuid, 'approver', 'hr.attendance.requests.read'),
    ('a1000000-0000-4000-8000-000000000002'::uuid, 'approver', 'hr.attendance.requests.approve'),
    ('a1000000-0000-4000-8000-000000000002'::uuid, 'approver', 'hr.attendance.requests.reject'),
    ('a1000000-0000-4000-8000-000000000002'::uuid, 'approver', 'hr.attendance.periods.read'),
    ('a1000000-0000-4000-8000-000000000002'::uuid, 'attendance_manager', 'hr.attendance.shifts.create'),
    ('a1000000-0000-4000-8000-000000000002'::uuid, 'attendance_manager', 'hr.attendance.shifts.read'),
    ('a1000000-0000-4000-8000-000000000002'::uuid, 'attendance_manager', 'hr.attendance.assignments.create'),
    ('a1000000-0000-4000-8000-000000000002'::uuid, 'attendance_manager', 'hr.attendance.assignments.read'),
    ('a1000000-0000-4000-8000-000000000002'::uuid, 'attendance_manager', 'hr.attendance.events.read'),
    ('a1000000-0000-4000-8000-000000000002'::uuid, 'attendance_manager', 'hr.attendance.requests.read'),
    ('a1000000-0000-4000-8000-000000000002'::uuid, 'attendance_manager', 'hr.attendance.periods.create'),
    ('a1000000-0000-4000-8000-000000000002'::uuid, 'attendance_manager', 'hr.attendance.periods.read'),
    ('a1000000-0000-4000-8000-000000000002'::uuid, 'attendance_manager', 'hr.attendance.periods.review'),
    ('a1000000-0000-4000-8000-000000000002'::uuid, 'attendance_manager', 'hr.attendance.periods.reconcile'),
    ('a1000000-0000-4000-8000-000000000002'::uuid, 'attendance_manager', 'hr.attendance.periods.confirm')
  ) AS p(application_id, role_code, permission)
)
INSERT INTO application_role_permissions
  (tenant_id, application_id, role_id, permission)
SELECT tenant.id, roles.application_id, roles.id, permissions.permission
FROM tenant
JOIN application_roles roles ON roles.tenant_id = tenant.id
JOIN grant_permissions permissions
  ON permissions.application_id = roles.application_id
 AND permissions.role_code = roles.code
ON CONFLICT DO NOTHING;

WITH tenant AS (
  SELECT id FROM tenants WHERE slug = 'attendance_integration'
), memberships AS (
  SELECT u.email, m.id
  FROM tenant_memberships m
  JOIN identity_users u ON u.id = m.user_id
  JOIN tenant ON tenant.id = m.tenant_id
), role_memberships AS (
  SELECT
    memberships.id AS membership_id,
    assignments.application_id,
    assignments.role_code
  FROM memberships
  JOIN (VALUES
    ('attendance.admin@example.test', 'a1000000-0000-4000-8000-000000000001'::uuid, 'publisher'),
    ('attendance.admin@example.test', 'a1000000-0000-4000-8000-000000000002'::uuid, 'attendance_manager'),
    ('attendance.employee@example.test', 'a1000000-0000-4000-8000-000000000002'::uuid, 'employee'),
    ('attendance.approver@example.test', 'a1000000-0000-4000-8000-000000000002'::uuid, 'approver')
  ) AS assignments(email, application_id, role_code)
    ON assignments.email = memberships.email
)
INSERT INTO app_membership_roles
  (tenant_id, application_id, membership_id, role_id, assigned_by_membership_id)
SELECT tenant.id, assignments.application_id, assignments.membership_id,
       roles.id,
       (SELECT id FROM memberships WHERE email = 'attendance.admin@example.test')
FROM tenant
JOIN role_memberships assignments ON TRUE
JOIN application_roles roles
  ON roles.tenant_id = tenant.id
 AND roles.application_id = assignments.application_id
 AND roles.code = assignments.role_code
ON CONFLICT DO NOTHING;

WITH tenant AS (
  SELECT id FROM tenants WHERE slug = 'attendance_integration'
), memberships AS (
  SELECT u.email, m.id
  FROM tenant_memberships m
  JOIN identity_users u ON u.id = m.user_id
  JOIN tenant ON tenant.id = m.tenant_id
), admin AS (
  SELECT id FROM memberships WHERE email = 'attendance.admin@example.test'
), employee AS (
  SELECT id FROM memberships WHERE email = 'attendance.employee@example.test'
), approver AS (
  SELECT id FROM memberships WHERE email = 'attendance.approver@example.test'
)
INSERT INTO employee_records
  (id, tenant_id, application_id, application_version_id,
   employee_code, full_name, department_ref, position_ref,
   account_membership_id, approver_membership_id, employment_status,
   effective_from, created_by_membership_id)
SELECT 'e1000000-0000-4000-8000-000000000001', tenant.id,
       'a1000000-0000-4000-8000-000000000001',
       'a1000000-0000-4000-8000-000000000011',
       'ATT-EMP-001', 'Synthetic Attendance Employee', 'unit-test',
       'employee-test', employee.id, approver.id, 'active',
       '2026-01-01T00:00:00Z', admin.id
FROM tenant CROSS JOIN admin CROSS JOIN employee CROSS JOIN approver
ON CONFLICT (id) DO NOTHING;
