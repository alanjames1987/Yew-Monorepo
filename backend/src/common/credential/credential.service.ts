import { Injectable } from '@nestjs/common';
import { Redis } from 'ioredis';
import { uuidv7 } from 'uuidv7';

import { CustomLoggerService } from '../logger/logger.service';
import { ContextService } from '../context/context.service';
import { UserIntegrationService } from '../../v1/user-integration/user-integration.service';

export type CredentialRefreshCallback = (
  currentCredentials: any,
) => Promise<any>;

@Injectable()
export class CredentialService {
  private redis: Redis;

  constructor(
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
    private readonly userIntegrationService: UserIntegrationService,
    redisConnectionUrl: string,
  ) {
    this.redis = new Redis(redisConnectionUrl);
  }

  // --------------------------------------------------------------------------
  // The same refresh protocol as getOAuthCredentials, split into steps a
  // worker in another process drives over the internal worker API (Epic
  // Ur41rC5J, Phase 3 step 4) - the refresh callback itself (the call to the
  // OAuth provider) runs in the worker, so it can't be passed in here. Same
  // lock key, same 30s expiry, same owner-checked release.
  // --------------------------------------------------------------------------

  private refreshLockKey(userIntegrationId: string): string {
    return `oauth:refresh:${userIntegrationId}`;
  }

  /**
   * Step 1: try to take the refresh lock. Returns the lock value (the
   * caller's proof of ownership) and the current credentials to refresh, or
   * null if another task holds the lock.
   */
  async tryAcquireRefreshLock(
    userIntegrationId: string,
  ): Promise<{ lockValue: string; credentials: any } | null> {
    const lockValue = uuidv7();
    const acquired = await this.redis.set(
      this.refreshLockKey(userIntegrationId),
      lockValue,
      'EX',
      30,
      'NX',
    );
    if (acquired !== 'OK') {
      return null;
    }
    this.logger.logWithContext(
      `Acquired OAuth refresh lock for user-integration ${userIntegrationId} (remote worker)`,
      {
        module: 'CredentialService',
        method: 'tryAcquireRefreshLock',
        ...this.contextService.getLoggingContext(),
        userIntegrationId,
      },
    );
    const integration =
      await this.userIntegrationService.readOnePolling(userIntegrationId);
    return { lockValue, credentials: integration.credentials };
  }

  /**
   * Step 2a: save refreshed credentials and release the lock - only if the
   * caller still owns it (a lock that expired and was re-taken by another
   * task must not be overwritten). Returns whether it was saved.
   */
  async completeRefresh(
    userIntegrationId: string,
    lockValue: string,
    credentials: any,
  ): Promise<boolean> {
    const context = {
      module: 'CredentialService',
      method: 'completeRefresh',
      ...this.contextService.getLoggingContext(),
      userIntegrationId,
    };
    const owner = await this.redis.get(this.refreshLockKey(userIntegrationId));
    if (owner !== lockValue) {
      this.logger.warnWithContext(
        `OAuth refresh result discarded for user-integration ${userIntegrationId}: lock no longer held by this worker`,
        context,
      );
      return false;
    }
    try {
      await this.userIntegrationService.updateOne({
        id: userIntegrationId,
        credentials,
      });
      this.logger.logWithContext(
        `Successfully refreshed OAuth tokens for user-integration ${userIntegrationId} (remote worker)`,
        context,
      );
      return true;
    } finally {
      await this.releaseRefreshLock(userIntegrationId, lockValue);
    }
  }

  /** Step 2b: release the lock without saving (the refresh failed). */
  async releaseRefreshLock(
    userIntegrationId: string,
    lockValue: string,
  ): Promise<void> {
    const script = `
      if redis.call("get", KEYS[1]) == ARGV[1] then
        return redis.call("del", KEYS[1])
      else
        return 0
      end
    `;
    await this.redis.eval(
      script,
      1,
      this.refreshLockKey(userIntegrationId),
      lockValue,
    );
    this.logger.logWithContext(
      `Released OAuth refresh lock for user-integration ${userIntegrationId} (remote worker)`,
      {
        module: 'CredentialService',
        method: 'releaseRefreshLock',
        ...this.contextService.getLoggingContext(),
        userIntegrationId,
      },
    );
  }

  /**
   * Step 1 (lock not acquired): whether another task is still refreshing.
   * When it's done the caller reads the fresh credentials with
   * readCredentials.
   */
  async isRefreshLocked(userIntegrationId: string): Promise<boolean> {
    return (
      (await this.redis.exists(this.refreshLockKey(userIntegrationId))) > 0
    );
  }

  /** The integration's full current credentials (internal use only). */
  async readCredentials(userIntegrationId: string): Promise<any> {
    const integration =
      await this.userIntegrationService.readOnePolling(userIntegrationId);
    return integration.credentials;
  }

  /**
   * Get OAuth credentials, refreshing if needed using distributed lock.
   * Prevents race conditions when multiple tasks need to refresh simultaneously.
   *
   * @param userIntegrationId - The user integration ID
   * @param refreshCallback - Callback function that performs the actual OAuth refresh
   * @returns Fresh credentials (either just refreshed or reloaded from DB)
   */
  async getOAuthCredentials(
    userIntegrationId: string,
    refreshCallback: CredentialRefreshCallback,
  ): Promise<any> {
    const context = {
      module: 'CredentialService',
      method: 'getOAuthCredentials',
      ...this.contextService.getLoggingContext(),
      userIntegrationId,
    };

    const lockKey = `oauth:refresh:${userIntegrationId}`;
    const lockTimeout = 30; // 30 seconds
    const lockValue = uuidv7(); // Unique identifier for this lock holder

    try {
      // Try to acquire lock (SET NX EX pattern)
      const acquired = await this.redis.set(
        lockKey,
        lockValue,
        'EX',
        lockTimeout,
        'NX',
      );

      if (acquired === 'OK') {
        // WE GOT THE LOCK - we're responsible for refreshing
        this.logger.logWithContext(
          `Acquired OAuth refresh lock for user-integration ${userIntegrationId}`,
          context,
        );

        try {
          // Get current credentials from database (includes credentials for refresh)
          const integration =
            await this.userIntegrationService.readOnePolling(userIntegrationId);

          this.logger.logWithContext(
            `Performing OAuth token refresh for user-integration ${userIntegrationId}`,
            context,
          );

          // Perform refresh using provided callback
          const newCredentials = await refreshCallback(integration.credentials);

          // Update database
          await this.userIntegrationService.updateOne({
            id: userIntegrationId,
            credentials: newCredentials,
          });

          this.logger.logWithContext(
            `Successfully refreshed OAuth tokens for user-integration ${userIntegrationId}`,
            context,
          );

          return newCredentials;
        } finally {
          // Release lock (only if we still own it)
          const script = `
            if redis.call("get", KEYS[1]) == ARGV[1] then
              return redis.call("del", KEYS[1])
            else
              return 0
            end
          `;
          await this.redis.eval(script, 1, lockKey, lockValue);

          this.logger.logWithContext(
            `Released OAuth refresh lock for user-integration ${userIntegrationId}`,
            context,
          );
        }
      } else {
        // SOMEONE ELSE HAS THE LOCK - wait for them to finish
        this.logger.logWithContext(
          `Waiting for OAuth refresh to complete for user-integration ${userIntegrationId}`,
          context,
        );

        // Poll for lock release (max 30 seconds)
        for (let i = 0; i < 60; i++) {
          await new Promise((resolve) => {
            return setTimeout(resolve, 500);
          }); // Wait 500ms

          const stillLocked = await this.redis.exists(lockKey);
          if (!stillLocked) {
            // Lock released - other task finished, reload credentials
            this.logger.logWithContext(
              `OAuth refresh completed by another task, reloading credentials for user-integration ${userIntegrationId}`,
              context,
            );

            // readOnePolling, not readOne: readOne returns the public view
            // (secrets redacted, OAuth tokens omitted), never the real
            // credentials an integration needs.
            const integration =
              await this.userIntegrationService.readOnePolling(
                userIntegrationId,
              );

            return integration.credentials;
          }
        }

        throw new Error(
          `Timeout waiting for OAuth refresh lock for user-integration ${userIntegrationId}`,
        );
      }
    } catch (error) {
      this.logger.errorWithContext(
        `Error in OAuth credential refresh for user-integration ${userIntegrationId}: ${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );
      throw error;
    }
  }

  /**
   * Clean up Redis connection on module destroy
   */
  async onModuleDestroy(): Promise<void> {
    await this.redis.quit();
  }
}
