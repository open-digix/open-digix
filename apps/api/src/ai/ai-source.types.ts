export interface AiSourceMutationResult {
  readonly sourceId: string;
  readonly jobId: string;
  readonly applicationVersionId: string;
}

export interface AiSourceGrant {
  readonly id: string;
  readonly tenantId: string;
  readonly sourceApplicationId: string;
  readonly sourceId: string;
  readonly targetApplicationId: string;
  readonly targetApplicationVersionId: string;
  readonly appShareId: string;
  readonly status: 'active' | 'revoked';
  readonly revision: number;
  readonly approvedByMembershipId: string;
  readonly createdByMembershipId: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly revokedAt: Date | null;
}
