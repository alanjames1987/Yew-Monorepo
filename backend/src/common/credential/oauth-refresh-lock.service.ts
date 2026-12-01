import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { OauthRefreshLockEntity } from './entities/oauth-refresh-lock.entity';

// Expiry uses the database's clock throughout, so backends on different
// machines agree on whether a lock is still held.
@Injectable()
export class OauthRefreshLockService {
  constructor(
    @InjectRepository(OauthRefreshLockEntity)
    private readonly lockRepository: Repository<OauthRefreshLockEntity>,
  ) {}

  // Atomic: inserts the lock, or takes over an expired one, or gets nothing.
  async acquireOne(
    userIntegrationId: string,
    lockValue: string,
    ttlSeconds: number,
  ): Promise<boolean> {
    const rows = await this.lockRepository.query(
      `INSERT INTO oauth_refresh_lock (user_integration_id, lock_value, expires_at)
       VALUES ($1, $2, clock_timestamp() + make_interval(secs => $3))
       ON CONFLICT (user_integration_id) DO UPDATE
         SET lock_value = EXCLUDED.lock_value, expires_at = EXCLUDED.expires_at
         WHERE oauth_refresh_lock.expires_at <= clock_timestamp()
       RETURNING lock_value`,
      [userIntegrationId, lockValue, ttlSeconds],
    );

    return rows.length > 0;
  }

  // The current holder's lock value, or null if it isn't held.
  async readOwner(userIntegrationId: string): Promise<string | null> {
    const entity = await this.lockRepository
      .createQueryBuilder('lock')
      .where('lock.user_integration_id = :userIntegrationId', {
        userIntegrationId,
      })
      .andWhere('lock.expires_at > clock_timestamp()')
      .getOne();

    return entity ? entity.lockValue : null;
  }

  // Only the holder can release it.
  async releaseOne(
    userIntegrationId: string,
    lockValue: string,
  ): Promise<void> {
    await this.lockRepository.delete({ userIntegrationId, lockValue });
  }

  async deleteExpired(): Promise<void> {
    await this.lockRepository
      .createQueryBuilder()
      .delete()
      .where('expires_at <= clock_timestamp()')
      .execute();
  }
}
