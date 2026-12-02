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
        'ai.sources.manage',
      ],
      componentVersions: {
        form: [1],
        table: [1],
        detail: [1],
        metric: [1],
        action: [1],
      },
    };
  }
}
