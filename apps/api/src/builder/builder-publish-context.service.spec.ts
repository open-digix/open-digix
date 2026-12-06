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
