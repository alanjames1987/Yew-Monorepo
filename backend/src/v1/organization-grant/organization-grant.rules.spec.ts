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
    organizationId: null,
    memberships: [home, other],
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
    expect(change(caller(['*']), [], ['team.create'], 'sam')).toThrow(
      OrganizationGrantSelfError,
    );
  });

  it('lets you give what you hold', () => {
    expect(
      change(caller(['organizationGrant.update'], ['team.create']), [
        'team.create',
      ]),
    ).not.toThrow();
  });

  it("refuses giving what you don't hold, and lists it", () => {
    const from = caller(['organizationGrant.update'], ['team.create']);
    expect(change(from, ['team.create', 'user.read.others'])).toThrow(
      OrganizationGrantNotHeldError,
    );
    try {
      change(from, ['user.read.others', '*'])();
    } catch (error) {
      expect((error as OrganizationGrantNotHeldError).permissions).toEqual([
        '*',
        'user.read.others',
      ]);
    }
  });

  it('counts the .others form as holding the plain one, not the reverse', () => {
    expect(change(caller(['user.read.others']), ['user.read'])).not.toThrow();
    expect(change(caller(['user.read']), ['user.read.others'])).toThrow(
      OrganizationGrantNotHeldError,
    );
  });

  it('only counts what you hold in that organization', () => {
    expect(change(caller(['*', other]), ['team.create'])).toThrow(
      OrganizationGrantNotHeldError,
    );
  });

  it('lets * give anything, * included', () => {
    expect(change(caller(['*']), ['*', 'user.delete.others'])).not.toThrow();
  });

  it("lets you take away what you don't hold, apart from *", () => {
    expect(
      change(caller(['organizationGrant.update']), [], ['apiKey.read']),
    ).not.toThrow();
  });

  it('only lets * take * away', () => {
    expect(change(caller(['organizationGrant.update']), [], ['*'])).toThrow(
      OrganizationGrantAdminError,
    );
    expect(change(caller(['*']), [], ['*'])).not.toThrow();
  });
});
