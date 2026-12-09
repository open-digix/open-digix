import type { Migration } from '../database/migrations';

export const attendanceSchedulingMigration: Migration = {
  id: '0024_attendance_shift_templates',
  sql: String.raw`
    CREATE TABLE attendance_shift_templates (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL,
      application_id uuid NOT NULL,
      application_version_id uuid NOT NULL,
      name varchar(160) NOT NULL CHECK (length(btrim(name)) > 0),
      time_zone varchar(80) NOT NULL,
      starts_at varchar(5) NOT NULL,
      ends_at varchar(5) NOT NULL,
      break_starts_at varchar(5),
      break_ends_at varchar(5),
      created_by_membership_id uuid NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (tenant_id, application_id, id),
      CHECK ((break_starts_at IS NULL) = (break_ends_at IS NULL)),
      FOREIGN KEY (tenant_id, application_id, application_version_id)
        REFERENCES application_versions (tenant_id, application_id, id) ON DELETE RESTRICT,
      FOREIGN KEY (tenant_id, created_by_membership_id)
        REFERENCES tenant_memberships (tenant_id, id) ON DELETE RESTRICT
    );
  `,
};
