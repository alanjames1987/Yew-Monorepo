import { DataSource } from 'typeorm';

import { App } from '../../util/app.module';
import { userMock } from '../../util/user.mock';
import {
  Caller,
  loadCaller,
  systemCaller,
} from '../../../src/common/permission/caller';
import {
  SecureRefusedError,
  assertWrite,
  secure,
} from '../../../src/common/permission/secure';
import { OrganizationService } from '../../../src/v1/organization/organization.service';
import { UserIntegrationEntity } from '../../../src/v1/user-integration/entities/user-integration.entity';
import { userIntegrationRecipe } from '../../../src/v1/user-integration/user-integration.permission';
import { TeamEntity } from '../../../src/v1/team/entities/team.entity';
import { teamRecipe } from '../../../src/v1/team/team.permission';
import { GrantEntity } from '../../../src/v1/grant/entities/grant.entity';
import { grantRecipe } from '../../../src/v1/grant/grant.permission';
import { OauthClientEntity } from '../../../src/v1/oauth-client/entities/oauth-client.entity';
import { oauthClientRecipe } from '../../../src/v1/oauth-client/oauth-client.permission';
import { userIntegrationEmbeddingConfigRecipe } from '../../../src/v1/user-integration-embedding-config/user-integration-embedding-config.permission';

// Permission recipes run against real rows (Trello RF4uCiqn). PROTOTYPE:
// no service calls secure() yet; this shows what it would do.
//
// Default organization: owner (owns it), alice, bob, carol.
// Finance team in Default: alice and bob.
// Acme organization: owner only.
// Everyone has one integration.
describe('Permission recipes (e2e)', () => {
  let options: Awaited<ReturnType<typeof App.init>>;
  let dataSource: DataSource;

  const ids: Record<string, string> = {};
  let defaultOrganizationId: string;
  let acmeId: string;
  let financeTeamId: string;

  beforeAll(async () => {
    options = await App.init();
    dataSource = options.dataSource;
    await App.clearDatabase();
  });

  afterAll(async () => {
    await App.clearDatabase();
    await App.close();
  });

  beforeEach(async () => {
    for (const [name, email] of [
      ['owner', 'owner@test.com'],
      ['alice', userMock.user.email],
      ['bob', userMock.user2.email],
      ['carol', 'carol@test.com'],
    ]) {
      const user = await options.REPOSITORIES.user.save(
        options.REPOSITORIES.user.create({ name, email, password: 'password' }),
      );
      ids[name] = user.id;
      await options.REPOSITORIES.userIntegration.save(
        options.REPOSITORIES.userIntegration.create({
          userId: user.id,
          integrationDomain: 'hello-world',
          name: `${name}'s`,
        }),
      );
    }
    // Start from no grants; each test gives exactly what it needs
    await dataSource.query('DELETE FROM "grant"');

    [{ id: defaultOrganizationId }] = await dataSource.query(
      'SELECT id FROM organization WHERE is_default',
    );
    acmeId = (
      await options.app
        .get(OrganizationService)
        .createOne({ userId: ids.owner, name: 'Acme' })
    ).id;
    await dataSource.query('DELETE FROM "grant"');

    [{ id: financeTeamId }] = await dataSource.query(
      `INSERT INTO team (organization_id, name) VALUES ($1, 'Finance') RETURNING id`,
      [defaultOrganizationId],
    );
    for (const name of ['alice', 'bob']) {
      await dataSource.query(
        'INSERT INTO team_user (organization_id, team_id, user_id) VALUES ($1, $2, $3)',
        [defaultOrganizationId, financeTeamId, ids[name]],
      );
    }
  });

  afterEach(async () => {
    await App.clearDatabase();
  });

  async function grant(
    user: string,
    permission: string,
    where: { organizationId?: string; teamId?: string },
  ) {
    await dataSource.query(
      'INSERT INTO "grant" (user_id, organization_id, team_id, permission) VALUES ($1, $2, $3, $4)',
      [
        ids[user],
        where.organizationId ?? null,
        where.teamId ?? null,
        permission,
      ],
    );
  }

  const caller = (name: string) => loadCaller(dataSource, ids[name]);

  // Whose integrations a caller sees with userIntegration.readMany
  async function integrationOwners(who: Caller): Promise<string[]> {
    const qb = dataSource
      .getRepository(UserIntegrationEntity)
      .createQueryBuilder('user_integration');
    secure(qb, userIntegrationRecipe, 'readMany', who);
    const rows = await qb.getMany();
    const names = Object.fromEntries(
      Object.entries(ids).map(([name, id]) => [id, name]),
    );
    return rows.map((row) => names[row.userId]).sort();
  }

  describe('rows owned by a user', () => {
    it('without .others, only your own', async () => {
      await grant('alice', 'userIntegration.readMany', {
        organizationId: defaultOrganizationId,
      });
      expect(await integrationOwners(await caller('alice'))).toEqual(['alice']);
    });

    it('with .others on the organization, everyone in it', async () => {
      await grant('alice', 'userIntegration.readMany.others', {
        organizationId: defaultOrganizationId,
      });
      expect(await integrationOwners(await caller('alice'))).toEqual([
        'alice',
        'bob',
        'carol',
        'owner',
      ]);
    });

    it('with .others on a team, only its members', async () => {
      await grant('alice', 'userIntegration.readMany.others', {
        teamId: financeTeamId,
      });
      expect(await integrationOwners(await caller('alice'))).toEqual([
        'alice',
        'bob',
      ]);
    });

    it('without the grant, nothing', async () => {
      await grant('alice', 'userIntegration.readOne', {
        organizationId: defaultOrganizationId,
      });
      expect(await integrationOwners(await caller('alice'))).toEqual([]);
    });

    it('the owner has * and so everyone in their organizations', async () => {
      expect(await integrationOwners(await caller('owner'))).toEqual([
        'alice',
        'bob',
        'carol',
        'owner',
      ]);
    });

    it('a system caller is not narrowed', async () => {
      expect(await integrationOwners(systemCaller('test'))).toHaveLength(4);
    });

    it('refuses a user on a system-only method', async () => {
      const qb = dataSource
        .getRepository(UserIntegrationEntity)
        .createQueryBuilder('user_integration');
      expect(() =>
        secure(qb, userIntegrationRecipe, 'readManyPolling', {
          kind: 'user',
          userId: ids.alice,
          grants: [],
        }),
      ).toThrow(SecureRefusedError);
    });
  });

  describe('rows owned by an organization', () => {
    async function teamNames(who: Caller): Promise<string[]> {
      const qb = dataSource
        .getRepository(TeamEntity)
        .createQueryBuilder('team');
      secure(qb, teamRecipe, 'readMany', who);
      return (await qb.getMany())
        .map(
          (team) =>
            `${team.organizationId === acmeId ? 'Acme' : 'Default'} ${team.name}`,
        )
        .sort();
    }

    it('reaches the organizations where you hold the grant', async () => {
      await grant('alice', 'team.readMany', {
        organizationId: defaultOrganizationId,
      });
      expect(await teamNames(await caller('alice'))).toEqual([
        'Default Finance',
        'Default Main',
      ]);
    });

    it("counts a team grant for the team's organization", async () => {
      await grant('alice', 'team.readMany', { teamId: financeTeamId });
      expect(await teamNames(await caller('alice'))).toEqual([
        'Default Finance',
        'Default Main',
      ]);
    });

    it('reaches nothing without the grant', async () => {
      expect(await teamNames(await caller('carol'))).toEqual([]);
    });
  });

  describe('own and all', () => {
    it('own: only your own rows, with no grant needed', async () => {
      await grant('alice', 'team.readOne', {
        organizationId: defaultOrganizationId,
      });
      await grant('bob', 'team.readOne', {
        organizationId: defaultOrganizationId,
      });
      const qb = dataSource
        .getRepository(GrantEntity)
        .createQueryBuilder('grant');
      secure(qb, grantRecipe, 'readMe', await caller('alice'));
      const rows = await qb.getMany();
      expect(rows.map((row) => row.userId)).toEqual([ids.alice]);
    });

    it('all: every row with the grant, none without', async () => {
      const query = async (who: Caller) => {
        const qb = dataSource
          .getRepository(OauthClientEntity)
          .createQueryBuilder('oauth_client');
        secure(qb, oauthClientRecipe, 'readMany', who);
        return qb.getQuery();
      };
      expect(await query(await caller('alice'))).toContain('1 = 0');

      await grant('alice', 'oauthClient.readMany', {
        organizationId: defaultOrganizationId,
      });
      expect(await query(await caller('alice'))).not.toContain('1 = 0');
    });
  });

  describe('writes', () => {
    it('a create must name you as the owner', async () => {
      await grant('alice', 'userIntegration.createOne', {
        organizationId: defaultOrganizationId,
      });
      const alice = await caller('alice');

      await expect(
        assertWrite(
          dataSource.manager,
          userIntegrationRecipe,
          'createOne',
          alice,
          {
            userId: ids.bob,
          },
        ),
      ).rejects.toThrow('userId has to be you');
      await expect(
        assertWrite(
          dataSource.manager,
          userIntegrationRecipe,
          'createOne',
          alice,
          {
            userId: ids.alice,
          },
        ),
      ).resolves.toBeUndefined();
    });

    it('an organization-owned create must be in an organization you hold the grant in', async () => {
      await grant('alice', 'team.createOne', {
        organizationId: defaultOrganizationId,
      });
      const alice = await caller('alice');

      await expect(
        assertWrite(dataSource.manager, teamRecipe, 'createOne', alice, {
          organizationId: acmeId,
        }),
      ).rejects.toThrow(SecureRefusedError);
      await expect(
        assertWrite(dataSource.manager, teamRecipe, 'createOne', alice, {
          organizationId: defaultOrganizationId,
        }),
      ).resolves.toBeUndefined();
    });

    it('a reference must point at a row you could act on under the other recipe', async () => {
      // alice can attach configs and update her own integrations, not bob's
      await grant('alice', 'userIntegrationEmbeddingConfig.createOne', {
        organizationId: defaultOrganizationId,
      });
      await grant('alice', 'userIntegration.updateOne', {
        organizationId: defaultOrganizationId,
      });
      const alice = await caller('alice');
      const [bobs] = await dataSource.query(
        'SELECT id FROM user_integration WHERE user_id = $1',
        [ids.bob],
      );
      const [alices] = await dataSource.query(
        'SELECT id FROM user_integration WHERE user_id = $1',
        [ids.alice],
      );

      await expect(
        assertWrite(
          dataSource.manager,
          userIntegrationEmbeddingConfigRecipe,
          'createOne',
          alice,
          { userIntegrationId: bobs.id },
        ),
      ).rejects.toThrow('userIntegrationId was not found');
      await expect(
        assertWrite(
          dataSource.manager,
          userIntegrationEmbeddingConfigRecipe,
          'createOne',
          alice,
          { userIntegrationId: alices.id },
        ),
      ).resolves.toBeUndefined();
    });
  });
});
