import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { GrantEntity } from './entities/grant.entity';

// Reads a user's grants for GrantGuard. Kept apart from any grant API so the
// @Global GrantAuthModule stays small and free of module cycles.
@Injectable()
export class GrantAuthService {
  constructor(
    @InjectRepository(GrantEntity)
    private readonly grantRepository: Repository<GrantEntity>,
  ) {}

  // Every permission the user holds, in any organization or team
  async readPermissionsForUser(userId: string): Promise<string[]> {
    const rows = await this.grantRepository
      .createQueryBuilder('grant')
      .select('DISTINCT grant.permission', 'permission')
      .where('grant.userId = :userId', { userId })
      .getRawMany<{ permission: string }>();
    return rows.map((row) => row.permission);
  }
}
