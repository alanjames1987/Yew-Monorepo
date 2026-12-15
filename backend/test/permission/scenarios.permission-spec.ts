import { App } from '../util/app.module';
import { teamRecipe } from '../../src/v1/team/team.permission';
import { userIntegrationRecipe } from '../../src/v1/user-integration/user-integration.permission';
import { MEMBER_PERMISSIONS } from '../../src/v1/permission/permission.list';
import { UserName, World } from './world';

// Who sees what, written as cases you can read (Trello RF4uCiqn, pdbQfza6).
// Each one gives grants, then says exactly whose rows each person gets. These are
// meant to grow into the answers for docs/developer-docs/backend/
// permissions-scenarios.md.
//
//   Default (owner olivia): Finance = alice, bob, erin; Sales = carol, dave,
//   erin; frank on no team. Acme (owner olivia): Ops = erin, gina.
//   zoe is in no organization.

interface Scenario {
  name: string;
  grant: Partial<Record<UserName, string[]>>;
  expect: Partial<
    Record<UserName, { integrations?: string[]; teams?: string[] }>
  >;
}

const scenarios: Scenario[] = [
  {
    name: 'nobody holds anything',
    grant: {},
    expect: {
      alice: { integrations: [], teams: [] },
      zoe: { integrations: [], teams: [] },
      // olivia owns both organizations, so she holds `*` in each: every team
      // in them, but only her own integrations, since she's on no team
      olivia: { integrations: ['olivia'], teams: ['Finance', 'Ops', 'Sales'] },
    },
  },
  {
    name: "being on a team shows what's shared with it",
    grant: { bob: ['userIntegration.readMany @ Default'] },
    // bob is on Finance with alice and erin; alice holds nothing
    expect: {
      bob: { integrations: ['alice', 'bob', 'erin'] },
      alice: { integrations: [] },
    },
  },
  {
    name: 'erin is on two teams in Default and one in Acme',
    grant: { erin: ['userIntegration.readMany @ Default'] },
    expect: {
      erin: {
        integrations: ['alice', 'bob', 'carol', 'dave', 'erin', 'gina'],
      },
    },
  },
  {
    name: 'gina, in Acme, never reaches Default',
    grant: { gina: ['userIntegration.readMany @ Acme'] },
    // Ops is Acme's team: erin shared hers with it, but nothing of Default's
    expect: { gina: { integrations: ['erin', 'gina'] } },
  },
  {
    name: 'frank is on no team, so he sees only his own',
    grant: { frank: ['userIntegration.readMany @ Default'] },
    expect: { frank: { integrations: ['frank'] } },
  },
  {
    name: 'a grant ended (soft-deleted) counts for nothing',
    grant: { alice: ['userIntegration.readMany @ Default ended'] },
    expect: { alice: { integrations: [] } },
  },
  {
    name: 'a grant left in an organization you are not in counts for nothing',
    grant: { zoe: ['userIntegration.readMany @ Default'] },
    expect: { zoe: { integrations: [] } },
  },
  {
    name: 'team.readMany reaches the teams of that organization',
    grant: { alice: ['team.readMany @ Default'] },
    expect: { alice: { teams: ['Finance', 'Sales'] } },
  },
  {
    name: 'team.readMany in Acme reaches only Acme teams',
    grant: { erin: ['team.readMany @ Acme'] },
    expect: { erin: { teams: ['Ops'] } },
  },
  {
    name: 'a grant on readOne is not a grant on readMany',
    grant: { alice: ['userIntegration.readOne @ Default'] },
    expect: { alice: { integrations: [] } },
  },
];

describe('Permission scenarios', () => {
  let world: World;

  beforeAll(async () => {
    const options = await App.init();
    await App.clearDatabase();
    world = new World(options.dataSource);
    await world.build();
  });

  afterAll(async () => {
    await App.clearDatabase();
    await App.close();
  });

  it.each(scenarios.map((s) => [s.name, s] as [string, Scenario]))(
    '%s',
    async (_name, scenario) => {
      await world.setGrants(scenario.grant);
      for (const [user, expected] of Object.entries(scenario.expect)) {
        const caller = await world.caller(user as UserName);
        const actual: Record<string, unknown> = { user };
        const wanted: Record<string, unknown> = { user };
        if (expected.integrations) {
          wanted.integrations = expected.integrations;
          actual.integrations = await world.visible(
            userIntegrationRecipe,
            'readMany',
            caller,
          );
        }
        if (expected.teams) {
          wanted.teams = expected.teams;
          actual.teams = await world.visible(
            teamRecipe,
            'readMany',
            caller,
            'id',
          );
        }
        expect(actual).toEqual(wanted);
      }
    },
  );

  it('every member holds the baseline, with no grant at all', async () => {
    await world.setGrants({});
    const alice = await world.caller('alice', MEMBER_PERMISSIONS);
    expect(
      await world.visible(userIntegrationRecipe, 'readMany', alice),
    ).toEqual(['alice', 'bob', 'erin']);
    // zoe is in no organization, so she has no baseline either
    const zoe = await world.caller('zoe', MEMBER_PERMISSIONS);
    expect(zoe.grants).toEqual([]);
  });

  // Decisions still open. Each becomes a scenario once it's settled.
  it.todo(
    'columns: a teammate reads a whole shared integration row, including any credentials',
  );
  it.todo(
    'an API key or MCP consent only reaches what its scope and its owner both allow',
  );
  it.todo('search: the OpenSearch filter matches userIntegration.readMany');
});
