import { Injectable } from '@nestjs/common';

import {
  BACKEND_INTERNAL_URL,
  HTTP_PORT,
  WORKER_API_TOKEN,
} from '../../common/config/secrets';
import {
  ContentExistenceChecker,
  ContentState,
  ContentStateReader,
  CredentialRefresher,
  IntegrationCredentials,
  KnownExternalIdsReader,
} from '../_base/main';
import type { TaskResultMessage } from './task-result.service';
import type { TaskEventMessage } from './task-event';

/**
 * The worker's only way to read from or write to the backend outside the
 * result channel (Epic Ur41rC5J, Phase 3 step 4): calls the internal worker
 * API (/v1/internal/worker/*, see InternalWorkerController) instead of
 * backend services in-process, so a worker can run with no database access.
 *
 * It hands integrations the SAME function shapes they always received
 * (ContentExistenceChecker, ContentStateReader, KnownExternalIdsReader, and
 * a credentialService with getOAuthCredentials(userIntegrationId, callback)),
 * so no integration code changes.
 *
 * Config: BACKEND_INTERNAL_URL (default http://localhost:HTTP_PORT - this
 * process, while workers still run inside the backend) and WORKER_API_TOKEN.
 */

const TOKEN_HEADER = 'x-canknowpy-worker-token';
const OAUTH_WAIT_INTERVAL_MS = 500;
const OAUTH_WAIT_ATTEMPTS = 60; // 30s, same as CredentialService

// Express's default JSON body limit is 100kb; a Jellyfin page of ~1000 ids
// exceeded it (HTTP 413). Id lists are sent in batches kept well under it.
const MAX_ID_BATCH_BYTES = 64 * 1024;

/** Splits ids into batches whose JSON stays under maxBytes each. */
export function batchIds(
  ids: string[],
  maxBytes = MAX_ID_BATCH_BYTES,
): string[][] {
  const batches: string[][] = [];
  let current: string[] = [];
  let size = 0;
  for (const id of ids) {
    const idBytes = Buffer.byteLength(JSON.stringify(id)) + 1;
    if (current.length > 0 && size + idBytes > maxBytes) {
      batches.push(current);
      current = [];
      size = 0;
    }
    current.push(id);
    size += idBytes;
  }
  if (current.length > 0) batches.push(current);
  return batches;
}

export type WorkerSyncStatus = 'reauth_required' | 'error';

export class BackendClientError extends Error {}

// A ContentState as the internal worker API sends it: dates as strings
interface ContentStateJson {
  externalId: string;
  externalTimestamp: string | null;
  createdAt: string | null;
  content?: Record<string, unknown>;
  searchableText?: string | null;
}

@Injectable()
export class BackendClient {
  private get baseUrl(): string {
    return (
      BACKEND_INTERNAL_URL || `http://localhost:${HTTP_PORT || 8443}`
    ).replace(/\/$/, '');
  }

  private async post<T>(path: string, body: object): Promise<T> {
    const url = `${this.baseUrl}/v1/internal/worker/${path}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        [TOKEN_HEADER]: WORKER_API_TOKEN,
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new BackendClientError(
        `Internal worker API ${path} returned HTTP ${response.status}${text ? `: ${text.slice(0, 200)}` : ''}`,
      );
    }
    return (await response.json()) as T;
  }

  /** The three content lookups integrations receive, for one integration. */
  contentLookupFor(userIntegrationId: string): {
    exists: ContentExistenceChecker;
    readStates: ContentStateReader;
    knownExternalIdsByPrefix: KnownExternalIdsReader;
  } {
    return {
      exists: async (externalIds) => {
        const found = new Set<string>();
        for (const batch of batchIds(externalIds)) {
          const response = await this.post<{ externalIds: string[] }>(
            'content/exists',
            { userIntegrationId, externalIds: batch },
          );
          response.externalIds.forEach((id) => found.add(id));
        }
        return found;
      },
      readStates: async (externalIds) => {
        const states = new Map<string, ContentState>();
        for (const batch of batchIds(externalIds)) {
          const response = await this.post<{ states: ContentStateJson[] }>(
            'content/states',
            { userIntegrationId, externalIds: batch },
          );
          for (const state of response.states) {
            states.set(state.externalId, {
              externalId: state.externalId,
              externalTimestamp: toDate(state.externalTimestamp),
              createdAt: toDate(state.createdAt),
              content: state.content,
              searchableText: state.searchableText,
            });
          }
        }
        return states;
      },
      knownExternalIdsByPrefix: async (prefix) => {
        const { externalIds } = await this.post<{ externalIds: string[] }>(
          'content/known-external-ids',
          { userIntegrationId, prefix },
        );
        return new Set(externalIds);
      },
    };
  }

  // The config of the integration's owner in the integration's
  // organization (Trello ejNdM3Ei): the backend looks the organization up
  // from the integration, so queued jobs carry nothing new
  async getIntegrationConfig(
    userIntegrationId: string,
    userId: string,
    integrationDomain: string,
  ): Promise<Record<string, unknown>> {
    const { config } = await this.post<{ config: Record<string, unknown> }>(
      'integration-config',
      { userIntegrationId, userId, integrationDomain },
    );
    return config || {};
  }

  /**
   * Applies a task result synchronously in the backend - the fallback when
   * the result is too large for the ingest queue or enqueueing failed
   * (ResultSubmitter). The route accepts large bodies (see main.ts).
   */
  async applyResult(message: TaskResultMessage): Promise<void> {
    await this.post('results', message);
  }

  /** Forwards a task lifecycle event to the task ledger (TaskEventForwarder). */
  async sendTaskEvent(message: TaskEventMessage): Promise<void> {
    await this.post('task-event', message);
  }

  async setSyncStatus(
    userIntegrationId: string,
    syncStatus: WorkerSyncStatus,
  ): Promise<void> {
    await this.post('sync-status', { userIntegrationId, syncStatus });
  }

  /**
   * Drop-in for CredentialService as integrations use it: the same
   * getOAuthCredentials(userIntegrationId, refreshCallback) contract and
   * the same distributed-lock semantics - the lock lives in the backend, the
   * refresh callback (the call to the OAuth provider) runs here.
   */
  readonly credentialService: CredentialRefresher = {
    getOAuthCredentials: async (userIntegrationId, refreshCallback) => {
      const lock = await this.post<{
        acquired: boolean;
        lockValue?: string;
        credentials?: IntegrationCredentials;
      }>('oauth/acquire', { userIntegrationId });

      if (lock.acquired && lock.lockValue) {
        let refreshed: IntegrationCredentials;
        try {
          refreshed = await refreshCallback(lock.credentials ?? {});
        } catch (error) {
          await this.post('oauth/release', {
            userIntegrationId,
            lockValue: lock.lockValue,
          }).catch(() => undefined);
          throw error;
        }
        await this.post('oauth/complete', {
          userIntegrationId,
          lockValue: lock.lockValue,
          credentials: refreshed,
        });
        return refreshed;
      }

      // Another task is refreshing - wait for it, then use its result.
      for (let i = 0; i < OAUTH_WAIT_ATTEMPTS; i++) {
        await new Promise((resolve) =>
          setTimeout(resolve, OAUTH_WAIT_INTERVAL_MS),
        );
        const status = await this.post<{
          locked: boolean;
          credentials?: IntegrationCredentials;
        }>('oauth/status', { userIntegrationId });
        if (!status.locked) {
          return status.credentials ?? {};
        }
      }
      throw new BackendClientError(
        `Timeout waiting for OAuth refresh lock for user-integration ${userIntegrationId}`,
      );
    },
  };
}

function toDate(value: unknown): Date | null {
  if (!value) return null;
  const date = new Date(value as string);
  return Number.isNaN(date.getTime()) ? null : date;
}
