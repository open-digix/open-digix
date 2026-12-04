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
 * Tightens the rejected purchase request invariant without editing migration
 * 0007, which may already be applied in shared environments.
 */
export const erpPurchaseRequestConstraintsMigration: Migration = {
  id: '0009_erp_purchase_request_constraints',
  sql: String.raw`
    ALTER TABLE purchase_requests
      DROP CONSTRAINT purchase_requests_rejection_reason_valid;

    ALTER TABLE purchase_requests
      ADD CONSTRAINT purchase_requests_rejection_reason_valid
      CHECK (
        status <> 'rejected'
        OR (
          rejection_reason IS NOT NULL
          AND length(btrim(rejection_reason)) > 0
        )
      );
  `,
};
