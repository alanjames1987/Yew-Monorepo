import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { ApiKeyEntity } from './entities/api-key.entity';

import { hashApiKey } from './api-key.hash';

// The single lookup the auth guards need: raw API key -> owning userId. Lives in
// its own @Global module (api-key-auth.module.ts) so it is injectable from every
// module where AuthorizationGuard / McpAuthorizationGuard are instantiated,
// without each of them importing an api-key module (and without the fragile
// re-export of a TypeOrmModule.forFeature, which does NOT propagate repository
// providers into consumer contexts).
@Injectable()
export class ApiKeyAuthService {
  constructor(
    @InjectRepository(ApiKeyEntity)
    private readonly apiKeyRepository: Repository<ApiKeyEntity>,
  ) {}

  // Resolves a raw key to its owning user, and the organization it was made
  // in (a key only ever works there, Trello ejNdM3Ei), via the indexed
  // SHA-256 digest, or null if no live key matches. Soft-deleted (revoked)
  // keys are excluded automatically, so a revoked key never authenticates.
  async resolve(
    rawKey: string,
  ): Promise<{ userId: string; organizationId: string } | null> {
    const apiKey = await this.apiKeyRepository.findOne({
      where: { keyHash: hashApiKey(rawKey) },
    });
    return apiKey
      ? { userId: apiKey.userId, organizationId: apiKey.organizationId }
      : null;
  }
}
