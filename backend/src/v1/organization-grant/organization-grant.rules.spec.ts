import { UserCaller } from '../../common/permission/caller';

import {
  OrganizationGrantAdminError,
  OrganizationGrantNotHeldError,
  OrganizationGrantSelfError,
} from './organization-grant.error';
import { assertCanChangeGrants } from './organization-grant.rules';

// Who may change whose permissions (Trello FE0TfPQU)
describe('assertCanChangeGrants', () => {
  const home = 'organization-home';
  const other = 'organization-other';

  const caller = (
    ...grants: [permission: string, organizationId?: string][]
  ): UserCaller => ({
    kind: 'user',
    userId: 'sam',
    grants: grants.map(([permission, organizationId = home]) => ({
      permission,
      organizationId,
    })),
  });

  const change =
    (
      from: UserCaller,
      added: string[],
      removed: string[] = [],
      userId = 'jo',
    ) =>
    () =>
      assertCanChangeGrants(from, home, userId, added, removed);

  it('refuses changing your own permissions, even holding *', () => {
    expect(change(caller(['*']), [], [], 'sam')).toThrow(
      OrganizationGrantSelfError,
    );
    expect(change(caller(['*']), [], ['team.createOne'], 'sam')).toThrow(
      OrganizationGrantSelfError,
    );
  });

  it('lets you give what you hold', () => {
    expect(
      change(caller(['organizationGrant.updateMany'], ['team.createOne']), [
        'team.createOne',
      ]),
    ).not.toThrow();
  });

  it("refuses giving what you don't hold, and lists it", () => {
    const from = caller(['organizationGrant.updateMany'], ['team.createOne']);
    expect(change(from, ['team.createOne', 'user.readMany.others'])).toThrow(
      OrganizationGrantNotHeldError,
    );
    try {
      change(from, ['user.readMany.others', '*'])();
    } catch (error) {
      expect((error as OrganizationGrantNotHeldError).permissions).toEqual([
        '*',
        'user.readMany.others',
      ]);
    }
  });

  it('counts the .others form as holding the plain one, not the reverse', () => {
    expect(
      change(caller(['user.readMany.others']), ['user.readMany']),
    ).not.toThrow();
    expect(change(caller(['user.readMany']), ['user.readMany.others'])).toThrow(
      OrganizationGrantNotHeldError,
    );
  });

  it('only counts what you hold in that organization', () => {
    expect(change(caller(['*', other]), ['team.createOne'])).toThrow(
      OrganizationGrantNotHeldError,
    );
  });

  it('lets * give anything, * included', () => {
    expect(change(caller(['*']), ['*', 'user.deleteOne.others'])).not.toThrow();
  });

  it("lets you take away what you don't hold, apart from *", () => {
    expect(
      change(caller(['organizationGrant.updateMany']), [], ['apiKey.readMany']),
    ).not.toThrow();
  });

  it('only lets * take * away', () => {
    expect(change(caller(['organizationGrant.updateMany']), [], ['*'])).toThrow(
      OrganizationGrantAdminError,
    );
    expect(change(caller(['*']), [], ['*'])).not.toThrow();
  });
});
