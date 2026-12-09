import type { Migration } from '../database/migrations';

export const attendanceCalendarMigration: Migration = {
  id: '0026_attendance_calendar_scopes',
  sql: String.raw`
    CREATE TABLE attendance_day_calendars (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      revision bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
      tenant_id uuid NOT NULL,
      application_id uuid NOT NULL,
      unit_ref varchar(160),
      effective_from date NOT NULL,
      days jsonb NOT NULL CHECK (jsonb_typeof(days) = 'array'),
      created_by_membership_id uuid NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (tenant_id, application_id, id),
      FOREIGN KEY (tenant_id, application_id)
        REFERENCES applications (tenant_id, id) ON DELETE RESTRICT,
      FOREIGN KEY (tenant_id, created_by_membership_id)
        REFERENCES tenant_memberships (tenant_id, id) ON DELETE RESTRICT
    );
    CREATE INDEX attendance_day_calendars_scope_idx ON attendance_day_calendars
      (tenant_id, application_id, unit_ref, effective_from DESC, revision DESC);
    CREATE TABLE attendance_team_scopes (
      tenant_id uuid NOT NULL,
      application_id uuid NOT NULL,
      membership_id uuid NOT NULL,
      source_application_id uuid NOT NULL,
      unit_ref varchar(160) NOT NULL,
      PRIMARY KEY (tenant_id, application_id, membership_id, source_application_id, unit_ref),
      FOREIGN KEY (tenant_id, application_id)
        REFERENCES applications (tenant_id, id) ON DELETE CASCADE,
      FOREIGN KEY (tenant_id, membership_id)
        REFERENCES tenant_memberships (tenant_id, id) ON DELETE CASCADE
    );
    ALTER TABLE attendance_shifts
      ADD COLUMN calendar_version_id uuid,
      ADD COLUMN holiday_override_reason varchar(1000),
      ADD CONSTRAINT attendance_shift_calendar_fk
        FOREIGN KEY (tenant_id, application_id, calendar_version_id)
        REFERENCES attendance_day_calendars (tenant_id, application_id, id)
        ON DELETE RESTRICT;
  `,
};
