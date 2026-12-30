import { App } from '../util/app.module';
import { teamRecipe } from '../../src/v1/team/team.permission';
import { userIntegrationRecipe } from '../../src/v1/user-integration/user-integration.permission';
import { MEMBER_PERMISSIONS } from '../../src/v1/permission/permission.list';
import { OrganizationName, UserName, World } from './world';

// Who sees what, written as cases you can read (Trello RF4uCiqn, pdbQfza6).
// Each one gives grants, then says exactly whose rows each person gets. These are
// meant to grow into the answers for docs/developer-docs/backend/
// permissions-scenarios.md.
//
//   Default (owner olivia): Finance = alice, bob, erin; Sales = carol, dave,
//   erin; frank on no team. Acme (owner olivia): Ops = erin, gina.
//   zoe is in no organization.
//
// Every request runs in one organization (Trello ejNdM3Ei): each person's
// in their first one unless the scenario names another. Everyone's
// integration is in their first organization, so erin's is in Default.

interface Scenario {
  name: string;
  // The organization everyone's request runs in, else their first
  organization?: OrganizationName;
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
      // in the one she's in, but only her own integrations, since she's on
      // no team
      olivia: { integrations: ['olivia'], teams: ['Finance', 'Sales'] },
    },
  },
  {
    name: "an owner in Acme sees Acme's teams, and none of Default's",
    organization: 'Acme',
    grant: {},
    // Her integration is in Default
    expect: { olivia: { integrations: [], teams: ['Ops'] } },
  },
  {
    name: "being on a team shows what's shared with it",
    grant: { bob: ['userIntegration.read @ Default'] },
    // bob is on Finance with alice and erin; alice holds nothing
    expect: {
      bob: { integrations: ['alice', 'bob', 'erin'] },
      alice: { integrations: [] },
    },
  },
  {
    name: 'erin is on two teams in Default and one in Acme: in Default, the two',
    grant: { erin: ['userIntegration.read @ Default'] },
    expect: {
      erin: { integrations: ['alice', 'bob', 'carol', 'dave', 'erin'] },
    },
  },
  {
    name: 'erin in Acme sees what is shared with Ops, and none of Default',
    organization: 'Acme',
    grant: { erin: ['userIntegration.read @ Acme'] },
    expect: { erin: { integrations: ['gina'] } },
  },
  {
    name: "erin's grant in Default gives her nothing in Acme",
    organization: 'Acme',
    grant: { erin: ['userIntegration.read @ Default'] },
    expect: { erin: { integrations: [] } },
  },
  {
    name: 'gina, in Acme, never reaches Default',
    grant: { gina: ['userIntegration.read @ Acme'] },
    // Ops is Acme's team, and erin's integration is in Default
    expect: { gina: { integrations: ['gina'] } },
  },
  {
    name: 'frank is on no team, so he sees only his own',
    grant: { frank: ['userIntegration.read @ Default'] },
    expect: { frank: { integrations: ['frank'] } },
  },
  {
    name: 'a grant ended (soft-deleted) counts for nothing',
    grant: { alice: ['userIntegration.read @ Default ended'] },
    expect: { alice: { integrations: [] } },
  },
  {
    name: 'a grant left in an organization you are not in counts for nothing',
    grant: { zoe: ['userIntegration.read @ Default'] },
    expect: { zoe: { integrations: [] } },
  },
  {
    name: 'team.read reaches the teams of that organization',
    grant: { alice: ['team.read @ Default'] },
    expect: { alice: { teams: ['Finance', 'Sales'] } },
  },
  {
    name: 'team.read in Acme reaches only Acme teams',
    organization: 'Acme',
    grant: { erin: ['team.read @ Acme'] },
    expect: { erin: { teams: ['Ops'] } },
  },
  {
    name: 'team.read in Acme reaches nothing while in Default',
    grant: { erin: ['team.read @ Acme'] },
    expect: { erin: { teams: [] } },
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
        const caller = scenario.organization
          ? await world.caller(user as UserName, [], scenario.organization)
          : await world.caller(user as UserName);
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
  it.todo('search: the OpenSearch filter matches userIntegration.read');
});
