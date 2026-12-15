import 'reflect-metadata';
import { ExecutionContext, ForbiddenException, Get } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';

import { HasGrantAction, HasGrantResource } from './grant.decorator';
import { GrantGuard, hasGrantAction, hasGrantResource } from './grant.guard';

describe('hasGrantResource / hasGrantAction', () => {
  it('lets * through everything', () => {
    expect(hasGrantResource(['*'], 'user')).toBe(true);
    expect(hasGrantAction(['*'], 'user', 'deleteOne')).toBe(true);
  });

  it('matches the resource on the first segment only', () => {
    expect(hasGrantResource(['user.readOne'], 'user')).toBe(true);
    expect(hasGrantResource(['userSession.readOne'], 'user')).toBe(false);
    expect(hasGrantResource([], 'user')).toBe(false);
  });

  it('matches the action on the first two segments', () => {
    const grants = ['userIntegration.readMany.others'];
    expect(hasGrantAction(grants, 'userIntegration', 'readMany')).toBe(true);
    expect(hasGrantAction(grants, 'userIntegration', 'readOne')).toBe(false);
    expect(hasGrantAction(grants, 'user', 'readMany')).toBe(false);
  });
});

describe('HasGrantResource', () => {
  it('only accepts resources and actions from the permission list', () => {
    // @ts-expect-error not a resource
    expect(() => HasGrantResource('nope')).not.toThrow();
    // @ts-expect-error not an action
    expect(() => HasGrantAction('nope')).not.toThrow();
    // @ts-expect-error .others is not part of an action
    expect(() => HasGrantAction('readMany.others')).not.toThrow();
  });

  it('adds GrantGuard to the controller', () => {
    @HasGrantResource('team')
    class TeamController {
      @Get()
      @HasGrantAction('readMany')
      readMany() {}
    }
    expect(Reflect.getMetadata(GUARDS_METADATA, TeamController)).toEqual([
      GrantGuard,
    ]);
  });

  it('refuses a method with no action that is not excluded', () => {
    expect(() => {
      @HasGrantResource('team')
      class TeamController {
        @Get()
        readMany() {}
      }
      return TeamController;
    }).toThrow(
      'TeamController.readMany needs HasGrantAction or to be excluded',
    );
  });

  it('ignores methods that are not routes', () => {
    expect(() => {
      @HasGrantResource('team')
      class TeamController {
        @Get()
        @HasGrantAction('readMany')
        readMany() {}

        helper() {}
      }
      return TeamController;
    }).not.toThrow();
  });

  it('refuses an action that makes no permission', () => {
    expect(() => {
      // oauthClient has no createOne
      @HasGrantResource('oauthClient')
      class OauthClientController {
        @Get()
        @HasGrantAction('createOne')
        createOne() {}
      }
      return OauthClientController;
    }).toThrow('oauthClient.createOne is not a permission');
  });

  it('refuses an excluded name that is not a method', () => {
    expect(() => {
      @HasGrantResource('userSession', { exclude: ['create'] })
      class UserSessionController {
        @Get()
        @HasGrantAction('readMany')
        readMany() {}
      }
      return UserSessionController;
    }).toThrow('excluded "create" is not a route');
  });

  it('refuses a method that is excluded and has an action', () => {
    expect(() => {
      @HasGrantResource('userSession', { exclude: ['readMany'] })
      class UserSessionController {
        @Get()
        @HasGrantAction('readMany')
        readMany() {}
      }
      return UserSessionController;
    }).toThrow('is excluded but also has HasGrantAction');
  });
});

describe('GrantGuard', () => {
  @HasGrantResource('userSession', { exclude: ['createOne', 'readMe'] })
  class UserSessionController {
    @Get()
    createOne() {}
    @Get()
    readMe() {}

    @Get()
    @HasGrantAction('readMany')
    readMany() {}
  }

  const user = { id: 'user-1' };

  function setup(grants: string[], request: Record<string, any> = {}) {
    const userService = { readOne: jest.fn().mockResolvedValue(user) };
    const caller = {
      kind: 'user',
      userId: user.id,
      grants: grants.map((permission) => ({
        permission,
        organizationId: 'org-1',
      })),
    };
    const grantAuthService = {
      readPermissionsForUser: jest.fn().mockResolvedValue(grants),
      readCaller: jest.fn().mockResolvedValue(caller),
    };
    const guard = new GrantGuard(
      userService as any,
      { resolveUserId: jest.fn() } as any,
      grantAuthService as any,
      new Reflector(),
    );
    const req: Record<string, any> = {
      session: { userId: user.id },
      ...request,
    };
    const context = (method: keyof UserSessionController) =>
      ({
        getClass: () => UserSessionController,
        getHandler: () => UserSessionController.prototype[method],
        switchToHttp: () => ({ getRequest: () => req }),
      }) as unknown as ExecutionContext;
    return { guard, context, req, grantAuthService };
  }

  it('lets excluded methods through without signing in', async () => {
    const { guard, context } = setup([], { session: undefined });
    await expect(guard.canActivate(context('createOne'))).resolves.toBe(true);
  });

  it('still needs a sign-in for a method that is not excluded', async () => {
    const { guard, context } = setup(['*'], { session: undefined });
    await expect(guard.canActivate(context('readMany'))).resolves.toBe(false);
  });

  it('allows the action with a matching grant and keeps the grants', async () => {
    const { guard, context, req } = setup(['userSession.readMany']);
    await expect(guard.canActivate(context('readMany'))).resolves.toBe(true);
    expect(req.user).toBe(user);
    expect(req.grants).toEqual(['userSession.readMany']);
    // and who services act for
    expect(req.caller).toEqual({
      kind: 'user',
      userId: user.id,
      grants: [{ permission: 'userSession.readMany', organizationId: 'org-1' }],
    });
  });

  it('allows everything with *', async () => {
    const { guard, context } = setup(['*']);
    await expect(guard.canActivate(context('readMany'))).resolves.toBe(true);
  });

  it('refuses without any grant on the resource', async () => {
    const { guard, context } = setup(['user.readMany']);
    await expect(guard.canActivate(context('readMany'))).rejects.toThrow(
      new ForbiddenException('Missing a grant for userSession'),
    );
  });

  it('refuses a grant on the resource for another action', async () => {
    const { guard, context } = setup(['userSession.deleteOne']);
    await expect(guard.canActivate(context('readMany'))).rejects.toThrow(
      new ForbiddenException('Missing the grant userSession.readMany'),
    );
  });

  it('takes the grants from the caller signing in loaded', async () => {
    const { guard, context, req, grantAuthService } = setup(['*']);
    await guard.canActivate(context('readMany'));
    await guard.canActivate(context('readMany'));
    expect(req.grants).toEqual(['*']);
    expect(grantAuthService.readPermissionsForUser).not.toHaveBeenCalled();
  });
});
