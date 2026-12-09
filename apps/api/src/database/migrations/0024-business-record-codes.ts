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

import type { Migration } from '../migrations';

/** Sequential codes are scoped to one tenant and application, never assigned by callers. */
export const businessRecordCodesMigration: Migration = {
  id: '0024_business_record_codes',
  sql: String.raw`
    -- Names and published snapshots may change; the URL key never does.
    CREATE FUNCTION keep_application_key() RETURNS trigger
    LANGUAGE plpgsql AS $$
    BEGIN
      IF NEW.app_key IS DISTINCT FROM OLD.app_key THEN
        RAISE EXCEPTION 'Application key cannot be changed';
      END IF;
      RETURN NEW;
    END;
    $$;

    CREATE TRIGGER applications_immutable_key
      BEFORE UPDATE ON applications
      FOR EACH ROW EXECUTE FUNCTION keep_application_key();

    ALTER TABLE business_records ADD COLUMN record_code bigint;

    WITH numbered AS (
      SELECT id, row_number() OVER (
        PARTITION BY tenant_id, application_id ORDER BY created_at, id
      ) AS code
      FROM business_records
    )
    UPDATE business_records b SET record_code = numbered.code
    FROM numbered WHERE b.id = numbered.id;

    CREATE TABLE business_record_code_counters (
      tenant_id uuid NOT NULL,
      application_id uuid NOT NULL,
      last_code bigint NOT NULL CHECK (last_code > 0),
      PRIMARY KEY (tenant_id, application_id),
      FOREIGN KEY (tenant_id, application_id)
        REFERENCES applications (tenant_id, id) ON DELETE RESTRICT
    );

    INSERT INTO business_record_code_counters (tenant_id, application_id, last_code)
    SELECT tenant_id, application_id, max(record_code)
    FROM business_records GROUP BY tenant_id, application_id;

    ALTER TABLE business_records
      ALTER COLUMN record_code SET NOT NULL,
      ADD CONSTRAINT business_records_record_code_positive CHECK (record_code > 0),
      ADD CONSTRAINT business_records_tenant_app_code_unique
        UNIQUE (tenant_id, application_id, record_code);

    CREATE FUNCTION assign_business_record_code() RETURNS trigger
    LANGUAGE plpgsql AS $$
    BEGIN
      IF TG_OP = 'UPDATE' THEN
        IF NEW.record_code IS DISTINCT FROM OLD.record_code
           OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
           OR NEW.application_id IS DISTINCT FROM OLD.application_id THEN
          RAISE EXCEPTION 'Business record identity cannot be changed';
        END IF;
        RETURN NEW;
      END IF;

      INSERT INTO business_record_code_counters (tenant_id, application_id, last_code)
      VALUES (NEW.tenant_id, NEW.application_id, 1)
      ON CONFLICT (tenant_id, application_id)
      DO UPDATE SET last_code = business_record_code_counters.last_code + 1
      RETURNING last_code INTO NEW.record_code;
      RETURN NEW;
    END;
    $$;

    CREATE TRIGGER business_records_assign_code
      BEFORE INSERT OR UPDATE ON business_records
      FOR EACH ROW EXECUTE FUNCTION assign_business_record_code();
  `,
};
