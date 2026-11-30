import { BadRequestException } from '@nestjs/common';
import { RuntimeController } from './runtime.controller';
import type { RuntimeService } from './runtime.service';

describe('RuntimeController', () => {
  const applicationId = '11111111-1111-4111-8111-111111111111';
  const context = {
    membership: {
      id: 'membership-a',
      tenant: { id: 'tenant-a' },
    },
  } as never;

  function createController() {
    const runtime = {
      getPublishedRuntime: jest.fn(),
      getDashboardSummary: jest.fn(),
    } as unknown as jest.Mocked<RuntimeService>;
    return { controller: new RuntimeController(runtime), runtime };
  }

  it('passes the verified tenant and membership to the current runtime route', async () => {
    const { controller, runtime } = createController();
    runtime.getPublishedRuntime.mockResolvedValue({} as never);

    await controller.getPublishedRuntime(applicationId, context);

    expect(runtime.getPublishedRuntime.mock.calls).toContainEqual([
      'tenant-a',
      'membership-a',
      applicationId,
    ]);
  });

  it('passes an explicit published version to the version route', async () => {
    const { controller, runtime } = createController();
    runtime.getPublishedRuntime.mockResolvedValue({} as never);

    await controller.getPublishedVersion(applicationId, '2', context);

    expect(runtime.getPublishedRuntime.mock.calls).toContainEqual([
      'tenant-a',
      'membership-a',
      applicationId,
      2,
    ]);
  });

  it('rejects an invalid version before querying the runtime service', () => {
    const { controller, runtime } = createController();

    expect(() =>
      controller.getPublishedVersion(applicationId, '0', context),
    ).toThrow(BadRequestException);
    expect(runtime.getPublishedRuntime.mock.calls).toHaveLength(0);
  });

  it('passes the verified scope to the dashboard summary route', async () => {
    const { controller, runtime } = createController();
    runtime.getDashboardSummary.mockResolvedValue({} as never);

    await controller.getDashboardSummary(applicationId, context);

    expect(runtime.getDashboardSummary.mock.calls).toContainEqual([
      'tenant-a',
      'membership-a',
      applicationId,
    ]);
  });
});
