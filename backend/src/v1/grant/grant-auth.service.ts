import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { loadCaller, UserCaller } from '../../common/permission/caller';

import { TeamGrantEntity } from '../team-grant/entities/team-grant.entity';

// Reads a user's permissions for GrantGuard. Kept apart from any grant API so
// the @Global GrantAuthModule stays small and free of module cycles.
@Injectable()
export class GrantAuthService {
  constructor(
    @InjectRepository(TeamGrantEntity)
    private readonly teamGrantRepository: Repository<TeamGrantEntity>,
  ) {}

  // Who a signed-in request acts for: the user and every permission their
  // teams hold, with the team each one comes from. Services narrow their
  // queries with it (Trello RF4uCiqn).
  async readCaller(userId: string): Promise<UserCaller> {
    return loadCaller(this.teamGrantRepository.manager, userId);
  }

  // Every permission the user holds through any of their teams
  async readPermissionsForUser(userId: string): Promise<string[]> {
    const rows: { permission: string }[] =
      await this.teamGrantRepository.manager.query(
        `SELECT DISTINCT team_grant.permission
         FROM team_grant
         JOIN team_user ON team_user.team_id = team_grant.team_id
         WHERE team_user.user_id = $1`,
        [userId],
      );
    return rows.map((row) => row.permission);
  }
}
