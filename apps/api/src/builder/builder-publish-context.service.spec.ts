import { BuilderPublishContextService } from './builder-publish-context.service';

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
    });
  });
});
