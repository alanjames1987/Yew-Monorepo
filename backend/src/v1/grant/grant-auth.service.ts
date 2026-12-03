import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { loadCaller, UserCaller } from '../../common/permission/caller';

import { GrantEntity } from './entities/grant.entity';
import { OrganizationEntity } from '../organization/entities/organization.entity';

// Reads a user's grants for GrantGuard. Kept apart from any grant API so the
// @Global GrantAuthModule stays small and free of module cycles.
@Injectable()
export class GrantAuthService {
  constructor(
    @InjectRepository(GrantEntity)
    private readonly grantRepository: Repository<GrantEntity>,
  ) {}

  // Who a signed-in request acts for: the user and every grant they hold,
  // with the organization or team each one is on. Services narrow their
  // queries with it (Trello RF4uCiqn).
  async readCaller(userId: string): Promise<UserCaller> {
    return loadCaller(this.grantRepository.manager, userId);
  }

  // Every permission the user holds, in any organization or team. An
  // organization's owner always has `*` (Trello KN5RHk0D), whatever their
  // grant rows say, so removing grants can never lock the owner out.
  async readPermissionsForUser(userId: string): Promise<string[]> {
    const rows = await this.grantRepository
      .createQueryBuilder('grant')
      .select('DISTINCT grant.permission', 'permission')
      .where('grant.userId = :userId', { userId })
      .getRawMany<{ permission: string }>();
    const permissions = rows.map((row) => row.permission);

    const ownsOrganization = await this.grantRepository.manager
      .getRepository(OrganizationEntity)
      .exists({ where: { ownerUserId: userId } });
    if (ownsOrganization && !permissions.includes('*')) {
      permissions.push('*');
    }

    return permissions;
  }
}
