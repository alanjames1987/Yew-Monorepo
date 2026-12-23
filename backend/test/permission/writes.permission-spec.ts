import { App } from '../util/app.module';
import { assertWrite } from '../../src/common/permission/secure';
import { MethodRule, actionOfMethod } from '../../src/common/permission/recipe';
import { PERMISSIONS } from '../../src/v1/permission/permission.list';
import { RecipeMethod, World, allMethods } from './world';

// What a create or update may write (Trello RF4uCiqn): owner fields and
// foreign keys. Who may change grants is in organization-grant.rules.ts
// (Trello FE0TfPQU), tested by organization-grant.rules.spec.ts and
// organization-grant.e2e-spec.ts.

const methods = allMethods();
const valueMethods = methods.filter(
  (m) => m.rule.values && Object.keys(m.rule.values).length,
);
const referenceMethods = methods.filter(
  (m) => m.rule.references && Object.keys(m.rule.references).length,
);
// Updates find their row through `rows`; these check what they may write
const updateMethods = methods.filter(
  (m) =>
    m.rule.rows &&
    /^update/.test(m.method) &&
    m.rule.rows.field !== 'id' &&
    m.recipe.entity,
);

const table = (list: RecipeMethod[]) =>
  list.map((m) => [m.label, m] as [string, RecipeMethod]);

describe('Permission writes', () => {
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

  const write = async (
    m: RecipeMethod,
    user: 'alice' | 'bob',
    values: Record<string, unknown>,
  ) =>
    assertWrite(
      world.dataSource.manager,
      m.recipe,
      m.method,
      await world.caller(user),
      values,
    );

  // Values that pass every owner check for alice in Default
  const ownValues = (m: RecipeMethod) =>
    Object.fromEntries(
      Object.entries(m.rule.values ?? {}).map(([key, subject]) => [
        key,
        subject === 'self' ? world.id('alice') : world.id('Default'),
      ]),
    );

  describe.each(table(valueMethods))('%s', (_label, m) => {
    it('is refused without the grant', async () => {
      await expect(write(m, 'alice', ownValues(m))).rejects.toThrow();
    });

    it('is allowed with the grant and your own values', async () => {
      await world.setGrants({ alice: [`${m.permission} @ Default`] });
      await expect(write(m, 'alice', ownValues(m))).resolves.toBeUndefined();
    });

    it("can't write someone else as the owner, even with .others", async () => {
      // .others only exists where the recipe reaches other people's rows,
      // and not for every method there (user.create has none)
      const ownsUsers = Object.values(m.recipe.methods).some(
        (rule: any) => rule?.rows?.withOthers === 'organization',
      );
      const others = `${m.permission}.others`;
      const withOthers =
        ownsUsers && (PERMISSIONS as readonly string[]).includes(others);
      await world.setGrants({
        alice: [`${withOthers ? others : m.permission} @ Default`],
      });
      for (const [key, subject] of Object.entries(m.rule.values!)) {
        const values = {
          ...ownValues(m),
          [key]: subject === 'self' ? world.id('bob') : world.id('Acme'),
        };
        await expect(write(m, 'alice', values)).rejects.toThrow();
      }
    });

    it('a grant in Acme allows writing into Acme only', async () => {
      await world.setGrants({ alice: [`${m.permission} @ Acme`] });
      const organizationKeys = Object.entries(m.rule.values!)
        .filter(([, subject]) => subject === 'organizations')
        .map(([key]) => key);
      for (const key of organizationKeys) {
        await expect(
          write(m, 'alice', { ...ownValues(m), [key]: world.id('Default') }),
        ).rejects.toThrow();
      }
    });
  });

  describe.each(table(updateMethods))('%s', (_label, m) => {
    it("can't move a row to another owner", async () => {
      await world.setGrants({ alice: [`${m.permission} @ Default`] });
      const field = m.rule.rows!.field;
      const elsewhere =
        m.rule.rows!.is === 'self' ? world.id('bob') : world.id('Acme');
      await expect(write(m, 'alice', { [field]: elsewhere })).rejects.toThrow();
    });
  });

  describe.each(table(referenceMethods))('%s', (_label, m) => {
    // Every grant this create needs, on Default: its own and each reference's
    const allGrants = () => [
      `${m.permission} @ Default`,
      ...Object.values(m.rule.references!).map((reference) => {
        const target = reference.recipe();
        const rule = (target.methods as Record<string, MethodRule<unknown>>)[
          reference.method
        ];
        return `${target.resource}.${rule.permission ?? actionOfMethod(reference.method)} @ Default`;
      }),
    ];

    it("can't point at a row you couldn't act on", async () => {
      await world.setGrants({ alice: allGrants() });
      for (const [key, reference] of Object.entries(m.rule.references!)) {
        const target = reference.recipe();
        const theirs = await world.rowOf(
          target,
          target.entity &&
            world.dataSource
              .getMetadata(target.entity)
              .findColumnWithPropertyName('userId')
            ? 'gina'
            : 'Acme',
        );
        await expect(
          write(m, 'alice', { ...ownValues(m), [key]: theirs }),
        ).rejects.toThrow(`${key} was not found`);
      }
    });

    it('can point at rows you could act on', async () => {
      await world.setGrants({ alice: allGrants() });
      const values: Record<string, unknown> = { ...ownValues(m) };
      for (const [key, reference] of Object.entries(m.rule.references!)) {
        const target = reference.recipe();
        values[key] = await world.rowOf(
          target,
          target.entity &&
            world.dataSource
              .getMetadata(target.entity)
              .findColumnWithPropertyName('userId')
            ? 'alice'
            : 'Default',
        );
      }
      await expect(write(m, 'alice', values)).resolves.toBeUndefined();
    });
  });
});
