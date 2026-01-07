import { Injectable, CanActivate, ExecutionContext } from '@nestjs/common';

// schemas

import { UserService } from '../../v1/user/user.service';

@Injectable()
export class AuthorizationGuard implements CanActivate {
  constructor(private readonly userService: UserService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();

    console.log(request.session);

    if (!request.session) {
      return false;
    }

    if (!request.session.userId) {
      return false;
    }

    const user = await this.userService.readOne({
      user: 'system',
      id: request.session.userId,
    });

    request.user = user;

    return true;
  }
}
