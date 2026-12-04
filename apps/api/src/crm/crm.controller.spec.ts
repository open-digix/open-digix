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

import { REQUIRED_APP_PERMISSION } from '../identity/app-permission.decorator';
import { CrmController } from './crm.controller';

describe('CRM route permissions', () => {
  it.each([
    ['customers', 'crm.customers.customers.read'],
    ['customer', 'crm.customers.customers.read'],
    ['createCustomer', 'crm.customers.customers.create'],
    ['contacts', 'crm.customers.contacts.read'],
    ['contact', 'crm.customers.contacts.read'],
    ['createContact', 'crm.customers.contacts.create_contact'],
    ['opportunities', 'crm.opportunities.opportunities.read'],
    ['opportunity', 'crm.opportunities.opportunities.read'],
    ['createOpportunity', 'crm.opportunities.opportunities.create'],
    ['advance', 'crm.opportunities.opportunities.advance'],
  ] as const)('%s requires %s', (method, permission) => {
    expect(
      Reflect.getMetadata(
        REQUIRED_APP_PERMISSION,
        Object.getOwnPropertyDescriptor(CrmController.prototype, method)
          ?.value as object,
      ),
    ).toEqual({ permission, appIdParam: 'appId' });
  });
});
