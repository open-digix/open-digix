/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import type { Migration } from '../migrations';

/**
 * A purchase request owns the workflow for its business record.
 * Keep that relationship one-to-one so a workflow instance cannot be
 * accidentally shared by multiple purchase requests.
 */
export const erpPurchaseRequestWorkflowMigration: Migration = {
  id: '0012_erp_purchase_request_workflow',
  sql: String.raw`
    ALTER TABLE purchase_requests
      ADD CONSTRAINT purchase_requests_business_record_unique
        UNIQUE (tenant_id, application_id, business_record_id);
  `,
};
