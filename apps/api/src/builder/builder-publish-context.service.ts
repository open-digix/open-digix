/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { Injectable } from '@nestjs/common';
import type { CatalogComponent } from '../catalog/catalog.types';

export interface BuilderPublishContext {
  readonly workflowTriggers: readonly {
    featureId: string;
    trigger: string;
  }[];
  readonly systemPermissions: readonly string[];
  readonly componentVersions: Readonly<
    Partial<Record<CatalogComponent, readonly number[]>>
  >;
}

/** Server-owned context used by draft, preview and publish validation. */
@Injectable()
export class BuilderPublishContextService {
  getContext(): BuilderPublishContext {
    return {
      workflowTriggers: [
        {
          featureId: 'erp.purchase_requests',
          trigger: 'submit',
        },
      ],
      systemPermissions: [
        'app.draft.read',
        'app.draft.write',
        'app.draft.validate',
        'app.source.write',
        'app.publish',
        'share.manage',
        'ai.ask',
        'ai.write.propose',
        'ai.write.create',
        'ai.write.update',
        'ai.write.delete',
        'ai.write.receive',
        'ai.write.approve',
        'ai.write.restore',
        'ai.runtime_data.read',
        'ai.runtime_data.read_all',
        'ai.sources.manage',
        'ai.egress.manage',
      ],
      componentVersions: {
        form: [1],
        table: [1],
        detail: [1],
        metric: [1],
        action: [1],
        my_tasks: [1],
        process_guard: [1],
        context_assistant: [1],
      },
    };
  }
}
