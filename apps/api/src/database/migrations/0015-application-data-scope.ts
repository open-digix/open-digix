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

/**
 * Gives business data an application-owned lifetime while retaining the
 * version foreign keys during the compatibility window. The trigger keeps
 * legacy writers working and prevents a row from being assigned to another
 * tenant/application scope.
 */
export const applicationDataScopeMigration: Migration = {
  id: '0015_application_data_scope',
  sql: String.raw`
    CREATE TABLE application_data_scopes (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL,
      application_id uuid NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT application_data_scopes_application_fk
        FOREIGN KEY (tenant_id, application_id)
        REFERENCES applications (tenant_id, id) ON DELETE RESTRICT,
      CONSTRAINT application_data_scopes_tenant_app_unique
        UNIQUE (tenant_id, application_id),
      CONSTRAINT application_data_scopes_tenant_id_id_unique
        UNIQUE (tenant_id, id),
      CONSTRAINT application_data_scopes_tenant_app_id_unique
        UNIQUE (tenant_id, application_id, id)
    );

    INSERT INTO application_data_scopes (tenant_id, application_id)
    SELECT tenant_id, id
    FROM applications
    ON CONFLICT (tenant_id, application_id) DO NOTHING;

    ALTER TABLE business_records
      ADD COLUMN data_scope_id uuid;
    ALTER TABLE materials
      ADD COLUMN data_scope_id uuid;
    ALTER TABLE purchase_requests
      ADD COLUMN data_scope_id uuid;
    ALTER TABLE purchase_request_lines
      ADD COLUMN data_scope_id uuid;
    ALTER TABLE inventory_receipts
      ADD COLUMN data_scope_id uuid;
    ALTER TABLE inventory_receipt_lines
      ADD COLUMN data_scope_id uuid;
    ALTER TABLE customers
      ADD COLUMN data_scope_id uuid;
    ALTER TABLE contacts
      ADD COLUMN data_scope_id uuid;
    ALTER TABLE opportunities
      ADD COLUMN data_scope_id uuid;
    ALTER TABLE opportunity_stage_events
      ADD COLUMN data_scope_id uuid;

    UPDATE business_records r
    SET data_scope_id = s.id
    FROM application_data_scopes s
    WHERE s.tenant_id = r.tenant_id
      AND s.application_id = r.application_id;
    UPDATE materials r
    SET data_scope_id = s.id
    FROM application_data_scopes s
    WHERE s.tenant_id = r.tenant_id
      AND s.application_id = r.application_id;
    UPDATE purchase_requests r
    SET data_scope_id = s.id
    FROM application_data_scopes s
    WHERE s.tenant_id = r.tenant_id
      AND s.application_id = r.application_id;
    UPDATE purchase_request_lines r
    SET data_scope_id = s.id
    FROM application_data_scopes s
    WHERE s.tenant_id = r.tenant_id
      AND s.application_id = r.application_id;
    UPDATE inventory_receipts r
    SET data_scope_id = s.id
    FROM application_data_scopes s
    WHERE s.tenant_id = r.tenant_id
      AND s.application_id = r.application_id;
    UPDATE inventory_receipt_lines r
    SET data_scope_id = s.id
    FROM application_data_scopes s
    WHERE s.tenant_id = r.tenant_id
      AND s.application_id = r.application_id;
    UPDATE customers r
    SET data_scope_id = s.id
    FROM application_data_scopes s
    WHERE s.tenant_id = r.tenant_id
      AND s.application_id = r.application_id;
    UPDATE contacts r
    SET data_scope_id = s.id
    FROM application_data_scopes s
    WHERE s.tenant_id = r.tenant_id
      AND s.application_id = r.application_id;
    UPDATE opportunities r
    SET data_scope_id = s.id
    FROM application_data_scopes s
    WHERE s.tenant_id = r.tenant_id
      AND s.application_id = r.application_id;
    UPDATE opportunity_stage_events r
    SET data_scope_id = s.id
    FROM application_data_scopes s
    WHERE s.tenant_id = r.tenant_id
      AND s.application_id = r.application_id;

    CREATE OR REPLACE FUNCTION set_application_data_scope()
    RETURNS trigger
    LANGUAGE plpgsql
    AS $$
    BEGIN
      SELECT id INTO NEW.data_scope_id
      FROM application_data_scopes
      WHERE tenant_id = NEW.tenant_id
        AND application_id = NEW.application_id;
      IF NEW.data_scope_id IS NULL THEN
        RAISE EXCEPTION 'application data scope is missing for tenant/application';
      END IF;
      RETURN NEW;
    END;
    $$;

    CREATE TRIGGER business_records_data_scope_trg
      BEFORE INSERT OR UPDATE OF tenant_id, application_id
      ON business_records
      FOR EACH ROW EXECUTE FUNCTION set_application_data_scope();
    CREATE TRIGGER materials_data_scope_trg
      BEFORE INSERT OR UPDATE OF tenant_id, application_id
      ON materials
      FOR EACH ROW EXECUTE FUNCTION set_application_data_scope();
    CREATE TRIGGER purchase_requests_data_scope_trg
      BEFORE INSERT OR UPDATE OF tenant_id, application_id
      ON purchase_requests
      FOR EACH ROW EXECUTE FUNCTION set_application_data_scope();
    CREATE TRIGGER purchase_request_lines_data_scope_trg
      BEFORE INSERT OR UPDATE OF tenant_id, application_id
      ON purchase_request_lines
      FOR EACH ROW EXECUTE FUNCTION set_application_data_scope();
    CREATE TRIGGER inventory_receipts_data_scope_trg
      BEFORE INSERT OR UPDATE OF tenant_id, application_id
      ON inventory_receipts
      FOR EACH ROW EXECUTE FUNCTION set_application_data_scope();
    CREATE TRIGGER inventory_receipt_lines_data_scope_trg
      BEFORE INSERT OR UPDATE OF tenant_id, application_id
      ON inventory_receipt_lines
      FOR EACH ROW EXECUTE FUNCTION set_application_data_scope();
    CREATE TRIGGER customers_data_scope_trg
      BEFORE INSERT OR UPDATE OF tenant_id, application_id
      ON customers
      FOR EACH ROW EXECUTE FUNCTION set_application_data_scope();
    CREATE TRIGGER contacts_data_scope_trg
      BEFORE INSERT OR UPDATE OF tenant_id, application_id
      ON contacts
      FOR EACH ROW EXECUTE FUNCTION set_application_data_scope();
    CREATE TRIGGER opportunities_data_scope_trg
      BEFORE INSERT OR UPDATE OF tenant_id, application_id
      ON opportunities
      FOR EACH ROW EXECUTE FUNCTION set_application_data_scope();
    CREATE TRIGGER opportunity_stage_events_data_scope_trg
      BEFORE INSERT OR UPDATE OF tenant_id, application_id
      ON opportunity_stage_events
      FOR EACH ROW EXECUTE FUNCTION set_application_data_scope();

    ALTER TABLE business_records
      ALTER COLUMN data_scope_id SET NOT NULL,
      ADD CONSTRAINT business_records_data_scope_fk
        FOREIGN KEY (tenant_id, application_id, data_scope_id)
        REFERENCES application_data_scopes (tenant_id, application_id, id)
        ON DELETE RESTRICT;
    ALTER TABLE materials
      ALTER COLUMN data_scope_id SET NOT NULL,
      ADD CONSTRAINT materials_data_scope_fk
        FOREIGN KEY (tenant_id, application_id, data_scope_id)
        REFERENCES application_data_scopes (tenant_id, application_id, id)
        ON DELETE RESTRICT;
    ALTER TABLE purchase_requests
      ALTER COLUMN data_scope_id SET NOT NULL,
      ADD CONSTRAINT purchase_requests_data_scope_fk
        FOREIGN KEY (tenant_id, application_id, data_scope_id)
        REFERENCES application_data_scopes (tenant_id, application_id, id)
        ON DELETE RESTRICT;
    ALTER TABLE purchase_request_lines
      ALTER COLUMN data_scope_id SET NOT NULL,
      ADD CONSTRAINT purchase_request_lines_data_scope_fk
        FOREIGN KEY (tenant_id, application_id, data_scope_id)
        REFERENCES application_data_scopes (tenant_id, application_id, id)
        ON DELETE RESTRICT;
    ALTER TABLE inventory_receipts
      ALTER COLUMN data_scope_id SET NOT NULL,
      ADD CONSTRAINT inventory_receipts_data_scope_fk
        FOREIGN KEY (tenant_id, application_id, data_scope_id)
        REFERENCES application_data_scopes (tenant_id, application_id, id)
        ON DELETE RESTRICT;
    ALTER TABLE inventory_receipt_lines
      ALTER COLUMN data_scope_id SET NOT NULL,
      ADD CONSTRAINT inventory_receipt_lines_data_scope_fk
        FOREIGN KEY (tenant_id, application_id, data_scope_id)
        REFERENCES application_data_scopes (tenant_id, application_id, id)
        ON DELETE RESTRICT;
    ALTER TABLE customers
      ALTER COLUMN data_scope_id SET NOT NULL,
      ADD CONSTRAINT customers_data_scope_fk
        FOREIGN KEY (tenant_id, application_id, data_scope_id)
        REFERENCES application_data_scopes (tenant_id, application_id, id)
        ON DELETE RESTRICT;
    ALTER TABLE contacts
      ALTER COLUMN data_scope_id SET NOT NULL,
      ADD CONSTRAINT contacts_data_scope_fk
        FOREIGN KEY (tenant_id, application_id, data_scope_id)
        REFERENCES application_data_scopes (tenant_id, application_id, id)
        ON DELETE RESTRICT;
    ALTER TABLE opportunities
      ALTER COLUMN data_scope_id SET NOT NULL,
      ADD CONSTRAINT opportunities_data_scope_fk
        FOREIGN KEY (tenant_id, application_id, data_scope_id)
        REFERENCES application_data_scopes (tenant_id, application_id, id)
        ON DELETE RESTRICT;
    ALTER TABLE opportunity_stage_events
      ALTER COLUMN data_scope_id SET NOT NULL,
      ADD CONSTRAINT opportunity_stage_events_data_scope_fk
        FOREIGN KEY (tenant_id, application_id, data_scope_id)
        REFERENCES application_data_scopes (tenant_id, application_id, id)
        ON DELETE RESTRICT;

    CREATE INDEX business_records_data_scope_idx
      ON business_records (tenant_id, application_id, data_scope_id, updated_at DESC);
    CREATE INDEX materials_data_scope_idx
      ON materials (tenant_id, application_id, data_scope_id, sku);
    CREATE INDEX purchase_requests_data_scope_idx
      ON purchase_requests (tenant_id, application_id, data_scope_id, created_at DESC);
    CREATE INDEX purchase_request_lines_data_scope_idx
      ON purchase_request_lines (tenant_id, application_id, data_scope_id);
    CREATE INDEX inventory_receipts_data_scope_idx
      ON inventory_receipts (tenant_id, application_id, data_scope_id, created_at DESC);
    CREATE INDEX inventory_receipt_lines_data_scope_idx
      ON inventory_receipt_lines (tenant_id, application_id, data_scope_id);
    CREATE INDEX customers_data_scope_idx
      ON customers (tenant_id, application_id, data_scope_id, created_at DESC);
    CREATE INDEX contacts_data_scope_idx
      ON contacts (tenant_id, application_id, data_scope_id, created_at DESC);
    CREATE INDEX opportunities_data_scope_idx
      ON opportunities (tenant_id, application_id, data_scope_id, created_at DESC);
    CREATE INDEX opportunity_stage_events_data_scope_idx
      ON opportunity_stage_events (tenant_id, application_id, data_scope_id, created_at DESC);

    CREATE OR REPLACE FUNCTION verify_application_data_scope_backfill()
    RETURNS void
    LANGUAGE plpgsql
    AS $$
    DECLARE missing_count bigint;
    BEGIN
      SELECT COALESCE(SUM(missing), 0) INTO missing_count
      FROM (
        SELECT COUNT(*) AS missing FROM business_records WHERE data_scope_id IS NULL
        UNION ALL SELECT COUNT(*) FROM materials WHERE data_scope_id IS NULL
        UNION ALL SELECT COUNT(*) FROM purchase_requests WHERE data_scope_id IS NULL
        UNION ALL SELECT COUNT(*) FROM purchase_request_lines WHERE data_scope_id IS NULL
        UNION ALL SELECT COUNT(*) FROM inventory_receipts WHERE data_scope_id IS NULL
        UNION ALL SELECT COUNT(*) FROM inventory_receipt_lines WHERE data_scope_id IS NULL
        UNION ALL SELECT COUNT(*) FROM customers WHERE data_scope_id IS NULL
        UNION ALL SELECT COUNT(*) FROM contacts WHERE data_scope_id IS NULL
        UNION ALL SELECT COUNT(*) FROM opportunities WHERE data_scope_id IS NULL
        UNION ALL SELECT COUNT(*) FROM opportunity_stage_events WHERE data_scope_id IS NULL
      ) checks;
      IF missing_count <> 0 THEN
        RAISE EXCEPTION 'application data scope backfill left % rows without ownership', missing_count;
      END IF;
    END;
    $$;
    SELECT verify_application_data_scope_backfill();
    DROP FUNCTION verify_application_data_scope_backfill();
  `,
};
