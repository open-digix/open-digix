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

import 'reflect-metadata';
import { REQUIRED_ROLES, RequireRoles } from './roles.decorator';
import { TENANT_CONTEXT_REQUIRED } from './tenant-context.decorator';

describe('RequireRoles', () => {
  class TestController {
    @RequireRoles(' Manager ', 'publisher', 'manager')
    endpoint(this: void): void {}
  }

  it('normalizes role codes and marks the endpoint as tenant-scoped', () => {
    expect(
      Reflect.getMetadata(REQUIRED_ROLES, TestController.prototype.endpoint),
    ).toEqual(['manager', 'publisher']);
    expect(
      Reflect.getMetadata(
        TENANT_CONTEXT_REQUIRED,
        TestController.prototype.endpoint,
      ),
    ).toBe(true);
  });

  it('rejects an empty role declaration', () => {
    expect(() => RequireRoles()).toThrow(
      'RequireRoles needs at least one role code',
    );
  });

  it('rejects a role code that cannot exist in the database schema', () => {
    expect(() => RequireRoles('invalid role')).toThrow(
      'RequireRoles received an invalid role code',
    );
  });
});
