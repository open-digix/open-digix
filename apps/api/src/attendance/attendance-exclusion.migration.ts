import type { Migration } from '../database/migrations';

/** Decisions are append-only; the latest decision for an event controls reconciliation. */
export const attendanceExclusionMigration: Migration = {
  id: '0030_attendance_event_exclusions',
  sql: `
    CREATE TABLE attendance_event_decisions (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL,
      application_id uuid NOT NULL,
      event_id uuid NOT NULL,
      action varchar(10) NOT NULL CHECK (action IN ('exclude', 'restore')),
      reason varchar(500) NOT NULL CHECK (length(btrim(reason)) >= 10),
      actor_membership_id uuid NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      FOREIGN KEY (tenant_id, application_id, event_id)
        REFERENCES attendance_events (tenant_id, application_id, id) ON DELETE RESTRICT,
      FOREIGN KEY (tenant_id, actor_membership_id)
        REFERENCES tenant_memberships (tenant_id, id) ON DELETE RESTRICT
    );
    CREATE INDEX attendance_event_decisions_latest_idx
      ON attendance_event_decisions (tenant_id, application_id, event_id, created_at DESC, id DESC);
    CREATE TRIGGER attendance_event_decisions_append_only
      BEFORE UPDATE OR DELETE ON attendance_event_decisions
      FOR EACH ROW EXECUTE FUNCTION attendance_append_only();
  `,
};
