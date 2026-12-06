/*
 * Copyright 2026 DigiX Lab
 * Licensed under the Apache License, Version 2.0 (the "License");
 */
import type { Pool, PoolClient } from 'pg';
import { CrmRepository } from './crm.repository';
import { advanceInput } from './crm.input';

describe('CRM HPDI process guard', () => {
  const scope = { tenantId: 'tenant', appId: 'app', membershipId: 'actor' };

  it('does not accept client-controlled guard flags', () => {
    expect(() =>
      advanceInput({
        expectedStage: 'qualified',
        expectedVersion: 1,
        requirePrimaryContact: false,
      }),
    ).toThrow();
  });

  it('blocks advancing without contact even without a client guard flag', async () => {
    const query = jest
      .fn()
      .mockResolvedValue({ rows: [{ customer_id: 'customer' }], rowCount: 1 });
    const repository = new CrmRepository({ query } as unknown as Pool);
    jest.spyOn(repository, 'hasPrimaryContact').mockResolvedValue(false);

    await expect(
      repository.advance(
        { query } as unknown as PoolClient,
        scope,
        'opportunity',
        'qualified',
        1,
      ),
    ).rejects.toMatchObject({ status: 422 });
    expect(
      query.mock.calls.every(
        ([sql]: [string]) => !sql.includes('UPDATE opportunities'),
      ),
    ).toBe(true);
  });
});
