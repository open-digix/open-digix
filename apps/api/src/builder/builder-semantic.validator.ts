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

import { Injectable } from '@nestjs/common';
import { validateBuilderFields } from './builder-field.validator';
import { validateBuilderGateways } from './builder-gateway.validator';
import { validateBuilderSteps } from './builder-step.validator';
import { validateBuilderTransitions } from './builder-transition.validator';
import type {
  BuilderApplicationDefinitionV1,
  BuilderValidationIssue,
} from './builder.types';
import { validateBuilderWorkflowGraph } from './builder-workflow-graph.validator';

export interface BuilderSemanticValidationResult {
  readonly valid: boolean;
  readonly issues: readonly BuilderValidationIssue[];
}

@Injectable()
export class BuilderSemanticValidator {
  validate(
    definition: BuilderApplicationDefinitionV1,
  ): BuilderSemanticValidationResult {
    const issues = [
      ...validateBuilderFields(definition.fields),
      ...validateBuilderSteps(definition),
      ...validateBuilderTransitions(definition),
      ...validateBuilderWorkflowGraph(definition),
      ...validateBuilderGateways(definition),
    ];

    return { valid: issues.length === 0, issues };
  }
}
