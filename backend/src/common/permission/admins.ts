import { UnprocessableEntityException } from '@nestjs/common';

// Every organization keeps at least one person on a team holding `*`, so
// someone can always run it (Trello 8rgMr2wW). Run this inside the
// transaction that removes someone or something, after the change: it
// throws, and the change rolls back, when nobody is left.

export class OrganizationNeedsAdminError extends UnprocessableEntityException {
  constructor() {
    super(
      'Someone in the organization must stay on a team that can do everything (*)',
    );
    this.name = 'organization.needsAdmin';
  }
}

export async function assertOrganizationHasAdmin(
  manager: { query: (sql: string, parameters?: unknown[]) => Promise<any[]> },
  organizationId: string,
): Promise<void> {
  const rows = await manager.query(
    `SELECT 1 FROM team_grant
     JOIN team ON team.id = team_grant.team_id
     JOIN team_user ON team_user.team_id = team.id
     WHERE team.organization_id = $1 AND team_grant.permission = '*'
     LIMIT 1`,
    [organizationId],
  );
  if (rows.length === 0) {
    throw new OrganizationNeedsAdminError();
  }
}
