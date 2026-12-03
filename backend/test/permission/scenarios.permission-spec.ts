import { App } from '../util/app.module';
import { teamRecipe } from '../../src/v1/team/team.permission';
import { userIntegrationRecipe } from '../../src/v1/user-integration/user-integration.permission';
import { UserName, World } from './world';

// Who sees what, written as cases you can read (Trello RF4uCiqn). Each one
// gives grants, then says exactly whose rows each person gets. These are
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
      olivia: {
        integrations: [
          'alice',
          'bob',
          'carol',
          'dave',
          'erin',
          'frank',
          'gina',
          'olivia',
        ],
        teams: ['Finance', 'Ops', 'Sales'],
      },
    },
  },
  {
    name: 'a regular member sees their own integrations',
    grant: { bob: ['userIntegration.readMany @ Default'] },
    expect: { bob: { integrations: ['bob'] }, alice: { integrations: [] } },
  },
  {
    name: 'team admin: alice holds .others on Finance',
    grant: { alice: ['userIntegration.readMany.others @ Finance'] },
    expect: {
      alice: { integrations: ['alice', 'bob', 'erin'] },
      // the grant is alice's, not the team's
      bob: { integrations: [] },
    },
  },
  {
    name: 'organization admin: carol holds .others on Default',
    grant: { carol: ['userIntegration.readMany.others @ Default'] },
    expect: {
      carol: {
        integrations: [
          'alice',
          'bob',
          'carol',
          'dave',
          'erin',
          'frank',
          'olivia',
        ],
      },
    },
  },
  {
    name: 'erin is on two teams and holds .others on both',
    grant: {
      erin: [
        'userIntegration.readMany.others @ Finance',
        'userIntegration.readMany.others @ Sales',
      ],
    },
    expect: {
      erin: { integrations: ['alice', 'bob', 'carol', 'dave', 'erin'] },
    },
  },
  {
    name: 'erin holds .others on Finance but only a plain grant on Sales',
    grant: {
      erin: [
        'userIntegration.readMany.others @ Finance',
        'userIntegration.readMany @ Sales',
      ],
    },
    expect: { erin: { integrations: ['alice', 'bob', 'erin'] } },
  },
  {
    name: 'a team in another organization: erin holds .others on Ops',
    grant: { erin: ['userIntegration.readMany.others @ Ops'] },
    expect: { erin: { integrations: ['erin', 'gina'] } },
  },
  {
    name: 'gina holds .others on Acme and never reaches Default',
    grant: { gina: ['userIntegration.readMany.others @ Acme'] },
    expect: { gina: { integrations: ['erin', 'gina', 'olivia'] } },
  },
  {
    name: "frank is on no team, so a team grant he doesn't have can't help him",
    grant: { alice: ['userIntegration.readMany.others @ Finance'] },
    expect: { frank: { integrations: [] } },
  },
  {
    name: 'team grant on teams: alice reaches the teams of her organization',
    grant: { alice: ['team.readMany @ Finance'] },
    expect: { alice: { teams: ['Finance', 'Sales'] } },
  },
  {
    name: 'a team grant in Acme reaches only Acme teams',
    grant: { erin: ['team.readMany @ Ops'] },
    expect: { erin: { teams: ['Ops'] } },
  },
  {
    name: 'a grant on readOne is not a grant on readMany',
    grant: { alice: ['userIntegration.readOne.others @ Default'] },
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

  // Decisions still open. Each becomes a scenario once it's settled.
  it.todo(
    'a grant held only in Acme: does erin see her own integrations everywhere, or only in Acme?',
  );
  it.todo(
    'columns: someone with .others reads a whole integration row, including any credentials',
  );
  it.todo(
    'an API key or MCP consent only reaches what its scope and its owner both allow',
  );
  it.todo('search: the OpenSearch filter matches userIntegration.readMany');
});
