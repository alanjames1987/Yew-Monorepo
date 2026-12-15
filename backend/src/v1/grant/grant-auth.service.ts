import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import {
  loadCaller,
  permissionsOf,
  UserCaller,
} from '../../common/permission/caller';

import { OrganizationGrantEntity } from '../organization-grant/entities/organization-grant.entity';

// Reads a user's permissions for GrantGuard. Kept apart from any grant API so
// the @Global GrantAuthModule stays small and free of module cycles.
@Injectable()
export class GrantAuthService {
  constructor(
    @InjectRepository(OrganizationGrantEntity)
    private readonly organizationGrantRepository: Repository<OrganizationGrantEntity>,
  ) {}

  // Who a signed-in request acts for: the user and every permission they
  // hold, with the organization each one is in. Services narrow their
  // queries with it (Trello RF4uCiqn).
  async readCaller(userId: string): Promise<UserCaller> {
    return loadCaller(this.organizationGrantRepository.manager, userId);
  }

  // Every permission the user holds, in any organization
  async readPermissionsForUser(userId: string): Promise<string[]> {
    return permissionsOf(await this.readCaller(userId));
  }
}
