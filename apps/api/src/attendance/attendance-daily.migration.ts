import type { Migration } from '../database/migrations';

export const attendanceDailyMigration: Migration = {
  id: '0025_attendance_daily_schedule',
  sql: String.raw`
    CREATE TABLE attendance_schedule_batches (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL,
      application_id uuid NOT NULL,
      application_version_id uuid NOT NULL,
      template_id uuid NOT NULL,
      template_fingerprint char(64) NOT NULL,
      selection jsonb NOT NULL,
      payload_fingerprint char(64) NOT NULL,
      idempotency_key varchar(200) NOT NULL,
      created_by_membership_id uuid NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (tenant_id, application_id, id),
      UNIQUE (tenant_id, application_id, idempotency_key),
      FOREIGN KEY (tenant_id, application_id, application_version_id)
        REFERENCES application_versions (tenant_id, application_id, id) ON DELETE RESTRICT,
      FOREIGN KEY (tenant_id, application_id, template_id)
        REFERENCES attendance_shift_templates (tenant_id, application_id, id) ON DELETE RESTRICT,
      FOREIGN KEY (tenant_id, created_by_membership_id)
        REFERENCES tenant_memberships (tenant_id, id) ON DELETE RESTRICT
    );
    ALTER TABLE attendance_shifts
      ADD COLUMN local_start_date date,
      ADD COLUMN schedule_batch_id uuid,
      ADD COLUMN template_id uuid,
      ADD COLUMN template_fingerprint char(64),
      ADD COLUMN break_snapshot jsonb,
      ADD COLUMN schedule_status varchar(12) NOT NULL DEFAULT 'active'
        CHECK (schedule_status IN ('active', 'cancelled')),
      ADD CONSTRAINT attendance_shift_batch_fk
        FOREIGN KEY (tenant_id, application_id, schedule_batch_id)
        REFERENCES attendance_schedule_batches (tenant_id, application_id, id),
      ADD CONSTRAINT attendance_shift_template_fk
        FOREIGN KEY (tenant_id, application_id, template_id)
        REFERENCES attendance_shift_templates (tenant_id, application_id, id);
    UPDATE attendance_shifts
      SET local_start_date = (starts_at AT TIME ZONE time_zone)::date
      WHERE ends_at <= starts_at + interval '24 hours';
    CREATE INDEX attendance_shifts_daily_idx
      ON attendance_shifts (tenant_id, application_id, local_start_date, id);
    CREATE TABLE attendance_daily_history (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL,
      application_id uuid NOT NULL,
      shift_id uuid NOT NULL,
      from_state jsonb NOT NULL,
      to_state jsonb NOT NULL,
      reason varchar(1000) NOT NULL CHECK (length(btrim(reason)) > 0),
      actor_membership_id uuid NOT NULL,
      changed_at timestamptz NOT NULL DEFAULT now(),
      FOREIGN KEY (tenant_id, application_id, shift_id)
        REFERENCES attendance_shifts (tenant_id, application_id, id) ON DELETE RESTRICT,
      FOREIGN KEY (tenant_id, actor_membership_id)
        REFERENCES tenant_memberships (tenant_id, id) ON DELETE RESTRICT
    );
    CREATE INDEX attendance_daily_history_shift_idx
      ON attendance_daily_history (tenant_id, application_id, shift_id, changed_at);
    CREATE TRIGGER attendance_daily_history_append_only
      BEFORE UPDATE OR DELETE ON attendance_daily_history
      FOR EACH ROW EXECUTE FUNCTION attendance_append_only();
  `,
};
