import { App } from '../util/app.module';
import { SecureRefusedError, secure } from '../../src/common/permission/secure';
import {
  MEMBERS,
  RecipeMethod,
  TEAM_ORGANIZATION,
  USERS,
  UserName,
  World,
  allMethods,
  sorted,
} from './world';

// Rules that must hold for every recipe, checked by looping over all of
// them (Trello RF4uCiqn). A new table is covered the day its recipe is
// written, with no new test.

const methods = allMethods();
const rowsMethods = methods.filter((m) => m.rule.rows && m.recipe.entity);
const ownMethods = methods.filter((m) => m.rule.own && m.recipe.entity);
const allKind = methods.filter((m) => m.rule.all && m.recipe.entity);
const systemMethods = methods.filter((m) => m.rule.system);

const table = (list: RecipeMethod[]) =>
  list.map((m) => [m.label, m] as [string, RecipeMethod]);

describe('Permission invariants', () => {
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

  afterEach(async () => {
    await world.setGrants({});
  });

  const checked = methods.filter(
    (m) =>
      m.permission &&
      (m.rule.rows || m.rule.all || m.rule.values || m.rule.references),
  );
  it.each(table(checked))(
    '%s checks a permission that exists',
    async (_label, m) => {
      const names = [m.permission!];
      if (m.rule.rows?.withOthers === 'members') {
        names.push(`${m.permission}.others`);
      }
      const rows: { name: string }[] = await world.dataSource.query(
        'SELECT name FROM permission WHERE name = ANY($1)',
        [names],
      );
      expect(rows.map((row) => row.name).sort()).toEqual(names.sort());
    },
  );

  it('the world has rows in every table a recipe protects', () => {
    expect(world.unseeded).toEqual({});
  });

  // A method whose table the world couldn't fill fails with the reason,
  // rather than passing with nothing to look at
  const requireSeeded = (m: RecipeMethod) => {
    const tableName = world.dataSource.getMetadata(m.recipe.entity!).tableName;
    if (!world.seeded.has(tableName)) {
      throw new Error(
        `The test world has no rows in ${tableName}: ${world.unseeded[tableName]}`,
      );
    }
  };

  // The widest grant a rule takes: .others where it reaches members
  const others = (m: RecipeMethod) =>
    m.rule.rows?.withOthers === 'members'
      ? `${m.permission}.others`
      : m.permission!;

  // What a plain grant reaches: your own rows, or the organization's rows
  const plain = (m: RecipeMethod, user: UserName, organization: string) =>
    m.rule.rows!.is === 'self' ? [user] : [organization];

  describe.each(table(rowsMethods))('%s', (_label, m) => {
    it('without any grant, nobody but the owner sees a row', async () => {
      requireSeeded(m);
      for (const user of USERS.filter((u) => u !== 'olivia')) {
        expect({
          user,
          sees: await world.visible(
            m.recipe,
            m.method,
            await world.caller(user),
          ),
        }).toEqual({ user, sees: [] });
      }
    });

    it('a plain grant on the organization reaches only what it should', async () => {
      requireSeeded(m);
      await world.setGrants({ alice: [`${m.permission} @ Default`] });
      expect(
        await world.visible(m.recipe, m.method, await world.caller('alice')),
      ).toEqual(plain(m, 'alice', 'Default'));
    });

    it('.others on the organization reaches its members', async () => {
      requireSeeded(m);
      await world.setGrants({ alice: [`${others(m)} @ Default`] });
      const expected =
        m.rule.rows!.withOthers === 'members'
          ? sorted(MEMBERS.Default)
          : plain(m, 'alice', 'Default');
      expect(
        await world.visible(m.recipe, m.method, await world.caller('alice')),
      ).toEqual(expected);
    });

    it('.others on a team reaches only that team', async () => {
      requireSeeded(m);
      await world.setGrants({ alice: [`${others(m)} @ Finance`] });
      const expected =
        m.rule.rows!.withOthers === 'members'
          ? sorted(MEMBERS.Finance)
          : plain(m, 'alice', TEAM_ORGANIZATION.Finance);
      expect(
        await world.visible(m.recipe, m.method, await world.caller('alice')),
      ).toEqual(expected);
    });

    it('a grant on a team never reaches more than the same grant on its organization', async () => {
      requireSeeded(m);
      await world.setGrants({ alice: [`${others(m)} @ Finance`] });
      const onTeam = await world.visible(
        m.recipe,
        m.method,
        await world.caller('alice'),
      );
      await world.setGrants({ alice: [`${others(m)} @ Default`] });
      const onOrganization = await world.visible(
        m.recipe,
        m.method,
        await world.caller('alice'),
      );
      expect(onOrganization).toEqual(expect.arrayContaining(onTeam));
    });

    // olivia is on both organizations' Admins teams (`*`), alone. Owning
    // gives nothing (Trello 8rgMr2wW): `*` reaches the organizations'
    // things, but other people's only through teammates, and she has none.
    it("an admin reaches their organizations' things, but only their teammates' own things", async () => {
      requireSeeded(m);
      // The people directory reaches everyone in her organizations
      const expected =
        m.rule.rows!.is !== 'self'
          ? ['Acme', 'Default']
          : m.rule.rows!.withOthers === 'organization'
            ? sorted([...MEMBERS.Default, ...MEMBERS.Acme])
            : ['olivia'];
      expect(
        await world.visible(m.recipe, m.method, await world.caller('olivia')),
      ).toEqual(expected);
    });

    it("no grant in Default reaches zoe's rows or Acme's rows", async () => {
      requireSeeded(m);
      await world.setGrants({ alice: ['* @ Default'] });
      const seen = await world.visible(
        m.recipe,
        m.method,
        await world.caller('alice'),
      );
      expect(seen).not.toContain('zoe');
      expect(seen).not.toContain('gina');
      expect(seen).not.toContain('Acme');
    });

    it("a team you're not on gives you nothing", async () => {
      requireSeeded(m);
      await world.setGrants({ carol: [`${others(m)} @ Sales`] });
      expect(
        await world.visible(m.recipe, m.method, await world.caller('alice')),
      ).toEqual([]);
    });
  });

  describe.each(table(ownMethods))('%s (own)', (_label, m) => {
    // Everyone holds something, so tables like `grant` have rows to find
    const someGrants = {
      alice: ['team.readMany @ Default'],
      bob: ['team.readMany @ Default'],
      gina: ['team.readMany @ Acme'],
    };

    // Whether a user has any row of their own in this table; olivia owns
    // the organizations, nobody else does
    const ownsRows = async (user: UserName) => {
      const metadata = world.dataSource.getMetadata(m.recipe.entity!);
      const column = metadata.findColumnWithPropertyName(m.rule.own as string)!;
      const [row] = await world.dataSource.query(
        `SELECT 1 FROM "${metadata.tableName}" WHERE "${column.databaseName}" = $1 LIMIT 1`,
        [world.id(user)],
      );
      return Boolean(row);
    };

    it('reaches only your own rows, with no grant', async () => {
      requireSeeded(m);
      await world.setGrants(someGrants);
      for (const user of ['alice', 'bob', 'zoe'] as UserName[]) {
        expect({
          user,
          sees: await world.visible(
            m.recipe,
            m.method,
            await world.caller(user),
          ),
        }).toEqual({ user, sees: (await ownsRows(user)) ? [user] : [] });
      }
    });

    it('does not widen with *', async () => {
      requireSeeded(m);
      await world.setGrants({ ...someGrants, alice: ['* @ Default'] });
      expect(
        await world.visible(m.recipe, m.method, await world.caller('alice')),
      ).toEqual((await ownsRows('alice')) ? ['alice'] : []);
    });
  });

  describe.each(table(allKind))('%s (all)', (_label, m) => {
    it('reaches nothing without the grant', async () => {
      requireSeeded(m);
      expect(
        await world.visible(m.recipe, m.method, await world.caller('alice')),
      ).toEqual([]);
    });

    it('reaches every row with the grant', async () => {
      requireSeeded(m);
      await world.setGrants({ alice: [`${m.permission} @ Default`] });
      expect(
        await world.visible(m.recipe, m.method, await world.caller('alice')),
      ).not.toEqual([]);
    });
  });

  describe.each(table(systemMethods))('%s (system)', (_label, m) => {
    it('refuses a user, even one holding *', async () => {
      await world.setGrants({ alice: ['* @ Default'] });
      const qb = world.dataSource
        .getRepository('user')
        .createQueryBuilder('secured');
      const caller = await world.caller('alice');
      expect(() => secure(qb, m.recipe, m.method, caller)).toThrow(
        SecureRefusedError,
      );
    });
  });
});
