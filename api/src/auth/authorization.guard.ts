import {
  Injectable,
  Inject,
  CanActivate,
  ExecutionContext,
} from '@nestjs/common';
import { Observable } from 'rxjs';

// schemas

import { UserService } from '../v1/user/user.service';

@Injectable()
export class AuthorizationGuard implements CanActivate {
  constructor(private readonly userService: UserService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();

    if (!request.session.userId) {
      return false;
    }

    const user = await this.userService.readOne({
      user: 'system',
      _id: request.session.userId,
    });

    request.user = user;

    return true;
  }
}
