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

import { BadRequestException } from '@nestjs/common';
import {
  parseCreateTenantMemberBody,
  parseTenantMembershipId,
  parseUpdateTenantMemberBody,
} from './tenant-member.input';

const valid = {
  lastName: 'Nguyễn Văn',
  firstName: 'An',
  email: 'An.Nguyen@Example.com',
  username: 'An.Nguyen',
};

function issuesOf(fn: () => unknown): Array<{ path: string }> {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(BadRequestException);
    const body = (error as BadRequestException).getResponse() as {
      error: { code: string; details: Array<{ path: string }> };
    };
    expect(body.error.code).toBe('INVALID_TENANT_MEMBER_INPUT');
    return body.error.details;
  }
  throw new Error('expected parse to fail');
}

describe('parseCreateTenantMemberBody', () => {
  it('normalizes email and username and defaults role to member', () => {
    expect(parseCreateTenantMemberBody(valid)).toEqual({
      lastName: 'Nguyễn Văn',
      firstName: 'An',
      email: 'an.nguyen@example.com',
      username: 'an.nguyen',
      role: 'member',
    });
  });

  it('accepts tenant_admin role', () => {
    expect(
      parseCreateTenantMemberBody({ ...valid, role: 'tenant_admin' }).role,
    ).toBe('tenant_admin');
  });

  it('rejects a password field and unknown roles', () => {
    const paths = issuesOf(() =>
      parseCreateTenantMemberBody({ ...valid, password: 'x', role: 'owner' }),
    ).map((issue) => issue.path);
    expect(paths).toEqual(expect.arrayContaining(['/password', '/role']));
  });

  it('rejects invalid email, username and missing names', () => {
    const paths = issuesOf(() =>
      parseCreateTenantMemberBody({
        email: 'not-an-email',
        username: '1bad name',
      }),
    ).map((issue) => issue.path);
    expect(paths).toEqual(
      expect.arrayContaining([
        '/lastName',
        '/firstName',
        '/email',
        '/username',
      ]),
    );
  });

  it('rejects non-object bodies', () => {
    expect(() => parseCreateTenantMemberBody([])).toThrow(BadRequestException);
  });
});

describe('parseUpdateTenantMemberBody', () => {
  it.each(['active', 'suspended', 'removed'])('accepts %s', (status) => {
    expect(parseUpdateTenantMemberBody({ status })).toEqual({ status });
  });

  it('rejects invited and extra keys', () => {
    expect(() => parseUpdateTenantMemberBody({ status: 'invited' })).toThrow(
      BadRequestException,
    );
    expect(() =>
      parseUpdateTenantMemberBody({ status: 'active', role: 'x' }),
    ).toThrow(BadRequestException);
  });
});

describe('parseTenantMembershipId', () => {
  it('normalizes a UUID', () => {
    expect(
      parseTenantMembershipId(' 0F19AE41-A31E-4FA4-A807-5CEDA90FAD71 '),
    ).toBe('0f19ae41-a31e-4fa4-a807-5ceda90fad71');
  });

  it('rejects other values', () => {
    expect(() => parseTenantMembershipId('abc')).toThrow(BadRequestException);
  });
});
