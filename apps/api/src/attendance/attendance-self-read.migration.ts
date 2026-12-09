import type { Migration } from '../database/migrations';

/** Existing employee roles must not retain the all-employees event permission. */
export const attendanceSelfReadMigration: Migration = {
  id: '0029_attendance_employee_event_read_self',
  sql: `
    INSERT INTO application_role_permissions
      (tenant_id, application_id, role_id, permission)
    SELECT p.tenant_id, p.application_id, p.role_id,
           'hr.attendance.events.read_self'
    FROM application_role_permissions p
    JOIN application_roles r
      ON r.tenant_id=p.tenant_id AND r.application_id=p.application_id
     AND r.id=p.role_id
    WHERE r.code='employee' AND p.permission='hr.attendance.events.read'
    ON CONFLICT DO NOTHING;

    DELETE FROM application_role_permissions p
    USING application_roles r
    WHERE r.tenant_id=p.tenant_id AND r.application_id=p.application_id
      AND r.id=p.role_id AND r.code='employee'
      AND p.permission='hr.attendance.events.read';
  `,
};
