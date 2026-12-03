import { App } from '../util/app.module';
import { assertWrite } from '../../src/common/permission/secure';
import { grantRecipe } from '../../src/v1/grant/grant.permission';
import { RecipeMethod, World, allMethods } from './world';

// What a create or update may write (Trello RF4uCiqn): owner fields,
// foreign keys, and grants themselves.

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
      // .others only exists where the recipe reaches other people's rows
      const ownsUsers = Object.values(m.recipe.methods).some(
        (rule: any) => rule?.rows?.withOthers,
      );
      await world.setGrants({
        alice: [`${m.permission}${ownsUsers ? '.others' : ''} @ Default`],
      });
      for (const [key, subject] of Object.entries(m.rule.values!)) {
        const values = {
          ...ownValues(m),
          [key]: subject === 'self' ? world.id('bob') : world.id('Acme'),
        };
        await expect(write(m, 'alice', values)).rejects.toThrow();
      }
    });

    it('a grant on a team allows writing into its organization only', async () => {
      await world.setGrants({ alice: [`${m.permission} @ Finance`] });
      await expect(write(m, 'alice', ownValues(m))).resolves.toBeUndefined();
      const organizationKeys = Object.entries(m.rule.values!)
        .filter(([, subject]) => subject === 'organizations')
        .map(([key]) => key);
      for (const key of organizationKeys) {
        await expect(
          write(m, 'alice', { ...ownValues(m), [key]: world.id('Acme') }),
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
      ...Object.values(m.rule.references!).map(
        (reference) =>
          `${reference.recipe().resource}.${reference.method} @ Default`,
      ),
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

  // Granting is the most important rule in the system: nobody can hand out
  // more than they hold. These describe how creating a grant should behave
  // once people (not only OrganizationService) can do it.
  //
  // Skipped: there is no way for a person to give a grant yet. The only
  // writer is OrganizationService giving a new organization's creator `*`,
  // so grant.createOne is `internal` and has no rule to test. Unskip these
  // with the grant endpoint and its rule.
  describe.skip('granting', () => {
    const giveGrant = (
      from: 'alice',
      values: {
        userId: string;
        permission: string;
        organizationId?: string;
        teamId?: string;
      },
    ) =>
      write({ recipe: grantRecipe, method: 'createOne' } as any, from, values);

    it("you can't give a permission you don't hold", async () => {
      await world.setGrants({ alice: ['team.readMany @ Default'] });
      await expect(
        giveGrant('alice', {
          userId: world.id('bob'),
          organizationId: world.id('Default'),
          permission: 'userIntegration.readMany',
        }),
      ).rejects.toThrow();
    });

    it("you can't give * unless you hold *", async () => {
      await world.setGrants({
        alice: ['userIntegration.readMany.others @ Default'],
      });
      await expect(
        giveGrant('alice', {
          userId: world.id('bob'),
          organizationId: world.id('Default'),
          permission: '*',
        }),
      ).rejects.toThrow();
    });

    it("you can't give yourself more than you hold", async () => {
      await world.setGrants({ alice: ['userIntegration.readMany @ Default'] });
      await expect(
        giveGrant('alice', {
          userId: world.id('alice'),
          organizationId: world.id('Default'),
          permission: 'userIntegration.readMany.others',
        }),
      ).rejects.toThrow();
    });

    it("a grant on a team can't be given on the whole organization", async () => {
      await world.setGrants({
        alice: ['userIntegration.readMany.others @ Finance'],
      });
      await expect(
        giveGrant('alice', {
          userId: world.id('bob'),
          organizationId: world.id('Default'),
          permission: 'userIntegration.readMany.others',
        }),
      ).rejects.toThrow();
    });

    it("you can't give a grant in another organization", async () => {
      await world.setGrants({ alice: ['* @ Default'] });
      await expect(
        giveGrant('alice', {
          userId: world.id('gina'),
          organizationId: world.id('Acme'),
          permission: 'userIntegration.readMany',
        }),
      ).rejects.toThrow();
    });
  });
});
