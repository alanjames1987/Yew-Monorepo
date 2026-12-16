import { Injectable } from '@nestjs/common';
import { uuidv7 } from 'uuidv7';

import { CustomLoggerService } from '../logger/logger.service';
import { ContextService } from '../context/context.service';
import { OauthRefreshLockService } from './oauth-refresh-lock.service';
import { UserIntegrationService } from '../../v1/user-integration/user-integration.service';
import { systemCaller } from '../permission/caller';
import type {
  CredentialRefresher,
  IntegrationCredentials,
} from '../../integration/_base/main';

export type CredentialRefreshCallback = (
  currentCredentials: IntegrationCredentials,
) => Promise<IntegrationCredentials>;

@Injectable()
export class CredentialService implements CredentialRefresher {
  constructor(
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
    private readonly userIntegrationService: UserIntegrationService,
    private readonly oauthRefreshLockService: OauthRefreshLockService,
  ) {}

  // --------------------------------------------------------------------------
  // The same refresh protocol as getOAuthCredentials, split into steps a
  // worker in another process drives over the internal worker API (Epic
  // Ur41rC5J, Phase 3 step 4) - the refresh callback itself (the call to the
  // OAuth provider) runs in the worker, so it can't be passed in here. Same
  // lock, same 30s expiry, same owner-checked release.
  // --------------------------------------------------------------------------

  /**
   * Step 1: try to take the refresh lock. Returns the lock value (the
   * caller's proof of ownership) and the current credentials to refresh, or
   * null if another task holds the lock.
   */
  async tryAcquireRefreshLock(userIntegrationId: string): Promise<{
    lockValue: string;
    credentials: IntegrationCredentials;
  } | null> {
    const lockValue = uuidv7();
    const acquired = await this.oauthRefreshLockService.acquireOne(
      userIntegrationId,
      lockValue,
      30,
    );
    if (!acquired) {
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
    credentials: IntegrationCredentials,
  ): Promise<boolean> {
    const context = {
      module: 'CredentialService',
      method: 'completeRefresh',
      ...this.contextService.getLoggingContext(),
      userIntegrationId,
    };
    const owner =
      await this.oauthRefreshLockService.readOwner(userIntegrationId);
    if (owner !== lockValue) {
      this.logger.warnWithContext(
        `OAuth refresh result discarded for user-integration ${userIntegrationId}: lock no longer held by this worker`,
        context,
      );
      return false;
    }
    try {
      await this.userIntegrationService.updateOne({
        caller: systemCaller('OAuth credential refresh, from a remote worker'),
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
    await this.oauthRefreshLockService.releaseOne(userIntegrationId, lockValue);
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
      (await this.oauthRefreshLockService.readOwner(userIntegrationId)) !== null
    );
  }

  /** The integration's full current credentials (internal use only). */
  async readCredentials(
    userIntegrationId: string,
  ): Promise<IntegrationCredentials> {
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
  ): Promise<IntegrationCredentials> {
    const context = {
      module: 'CredentialService',
      method: 'getOAuthCredentials',
      ...this.contextService.getLoggingContext(),
      userIntegrationId,
    };

    const lockTimeout = 30; // 30 seconds
    const lockValue = uuidv7(); // Unique identifier for this lock holder

    try {
      // Try to acquire lock (insert, or take over an expired one)
      const acquired = await this.oauthRefreshLockService.acquireOne(
        userIntegrationId,
        lockValue,
        lockTimeout,
      );

      if (acquired) {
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
            caller: systemCaller('OAuth credential refresh'),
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
          await this.oauthRefreshLockService.releaseOne(
            userIntegrationId,
            lockValue,
          );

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

          const stillLocked = await this.isRefreshLocked(userIntegrationId);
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
}
