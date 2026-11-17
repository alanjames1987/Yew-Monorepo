import { Injectable, CanActivate, ExecutionContext } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

// schemas

import { UserService } from '../../v1/user/user.service';

import { ApiKeyEntity } from '../../v1/api-key/entities/api-key.entity';
import { hashApiKey } from '../../v1/api-key/api-key.hash';

@Injectable()
export class AuthorizationGuard implements CanActivate {
  constructor(
    private readonly userService: UserService,
    @InjectRepository(ApiKeyEntity)
    private readonly apiKeyRepository: Repository<ApiKeyEntity>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();

    // API key auth (Authorization: Bearer <key>) - stateless, no session. A
    // presented bearer token is validated as an API key; if it is missing or
    // invalid we reject outright rather than silently falling through to the
    // session path, so a bad key never masquerades as an anonymous request.
    const authorization: string | undefined = request.headers?.authorization;
    if (authorization?.startsWith('Bearer ')) {
      const rawKey = authorization.slice('Bearer '.length).trim();
      if (!rawKey) {
        return false;
      }

      // Soft-deleted keys are excluded automatically, so a revoked key can
      // never authenticate.
      const apiKey = await this.apiKeyRepository.findOne({
        where: { keyHash: hashApiKey(rawKey) },
      });
      if (!apiKey) {
        return false;
      }

      request.user = await this.userService.readOne({
        user: 'system',
        id: apiKey.userId,
      });

      return true;
    }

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
