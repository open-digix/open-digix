/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { BuilderPublishContextService } from './builder-publish-context.service';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { AppV2Validator } from '../validator/app-v2.validator';
import { CatalogService } from '../catalog/catalog.service';

describe('BuilderPublishContextService', () => {
  it('returns server-owned validation context', () => {
    const context = new BuilderPublishContextService().getContext();

    expect(context.workflowTriggers).toEqual([
      { featureId: 'erp.purchase_requests', trigger: 'submit' },
    ]);
    expect(context.systemPermissions).toEqual(
      expect.arrayContaining(['app.publish', 'app.draft.write', 'ai.ask']),
    );
    expect(context.componentVersions).toEqual({
      form: [1],
      table: [1],
      detail: [1],
      metric: [1],
      action: [1],
      my_tasks: [1],
      process_guard: [1],
      context_assistant: [1],
    });
  });

  it('accepts the HPDI ERP draft with the server-owned component versions', () => {
    const definition: unknown = JSON.parse(
      readFileSync(
        resolve(process.cwd(), '..', '..', 'docs/examples/erp-a-app-v2.5.json'),
        'utf8',
      ),
    );
    const result = new AppV2Validator().validate(definition, {
      target: 'draft',
      catalog: new CatalogService().getFeatures(),
      ...new BuilderPublishContextService().getContext(),
    });
    expect(result).toEqual({ valid: true, issues: [] });
  });
});
