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
