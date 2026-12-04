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

import { provisionAuthDemo } from './auth-demo-provisioner';

void provisionAuthDemo()
  .then((result) => {
    console.log('Synthetic auth demo provisioned');
    console.log(`Keycloak subject: ${result.keycloakSubject}`);
    console.log(`DigiX identity user: ${result.identityUserId}`);
    console.log(`Tenant: ${result.tenantId}`);
    console.log(`Membership: ${result.membershipId}`);
    console.log(`Roles: ${result.roles.join(', ')}`);
  })
  .catch((error: unknown) => {
    console.error('Synthetic auth demo provisioning failed', error);
    process.exitCode = 1;
  });
