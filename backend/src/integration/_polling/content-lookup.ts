/**
 * ============================================================================
 * OVERVIEW
 * ============================================================================
 *
 * This file defines one class, `UserIntegrationContentLookup`, which gives
 * an integration plugin a simple way to ask two questions without needing to
 * know anything about how the database actually works: "have I already
 * saved this?" and "what did I save for this last time?".
 * `PollingProcessor.handleTask` creates a fresh `UserIntegrationContentLookup`
 * instance for every task it runs, scoped to that one `userIntegrationId`,
 * and passes its `exists`/`readStates` methods into the integration plugin
 * so the plugin can avoid redoing work it's already done.
 *
 * ============================================================================
 * STEP BY STEP
 * ============================================================================
 *
 * 1. constructor(userIntegrationContentService: UserIntegrationContentService, userIntegrationId: string)
 *    Both stored as private readonly fields. userIntegrationId is a real
 *    constructor argument here (not closed over from an enclosing function),
 *    which is what lets a fresh instance be created per task run in
 *    PollingProcessor without any shared/stale state risk.
 *
 * 2. exists: ContentExistenceChecker = async (externalIds: string[]): Promise<Set<string>>
 *    Declared with the exact function-type alias BaseIntegration expects
 *    (see integration/_base/main.ts), so this can be passed directly with no
 *    wrapping.
 *      - Empty input -> return empty Set immediately (no DB call).
 *      - Otherwise: { results } = await userIntegrationContentService.readMany({
 *        inUserIntegrationIds: [userIntegrationId], inExternalIds: externalIds })
 *        -> results: UserIntegrationContent[]
 *      - Returns new Set(results.map(r => r.externalId)) - the subset of the
 *        input externalIds that already have a saved row.
 *
 * 3. readStates: ContentStateReader = async (externalIds: string[]): Promise<Map<string, ContentState>>
 *    Also typed to the exact alias BaseIntegration expects.
 *      - latest = await userIntegrationContentService.readLatestByExternalIds({
 *        userIntegrationId, externalIds }) -> Map<string, UserIntegrationContent>
 *      - Rebuilds that into a Map<string, ContentState>, where ContentState
 *        is { externalId, externalTimestamp, createdAt, content?,
 *        searchableText? } - a narrower shape than UserIntegrationContent
 *        (drops id, userId, integrationDomain, integrationVersion,
 *        contentSize, updatedAt - the integration plugin only needs enough
 *        to decide "has this changed since I last saw it", see
 *        PollingService.hasContentChanged for the equivalent comparison done
 *        on the write side).
 *
 * 4. knownExternalIdsByPrefix: KnownExternalIdsReader = async (prefix: string): Promise<Set<string>>
 *    For integrations that can list a whole namespace at once (FTP
 *    directories, crawled URL trees): all currently-known externalIds
 *    starting with `prefix`, so the plugin can diff "what we already have
 *    under here" against "what's actually still there" and emit a delete
 *    for anything missing - nothing on the write side infers a delete from
 *    an id simply not showing up again (see ContentReconciliationService).
 *      - delegates directly to userIntegrationContentService.readKnownExternalIdsByPrefix({
 *        userIntegrationId, prefix }).
 */

import {
  ContentExistenceChecker,
  ContentState,
  ContentStateReader,
  KnownExternalIdsReader,
} from '../_base/main';

import { UserIntegrationContentService } from '../../v1/user-integration-content/user-integration-content.service';
import { systemCaller } from '../../common/permission/caller';

/**
 * The "have I already got this?" lookups an integration needs while running
 * a task, scoped to one userIntegrationId.
 *
 * `exists`/`readStates` are declared as `ContentExistenceChecker`/
 * `ContentStateReader` - the exact function shapes BaseIntegration expects -
 * so this class can be handed straight to loadIntegrationInstance() without
 * any wrapping. userIntegrationId is a real constructor argument here, not a
 * variable captured from an enclosing function.
 */
export class UserIntegrationContentLookup {
  constructor(
    private readonly userIntegrationContentService: UserIntegrationContentService,
    private readonly userIntegrationId: string,
  ) {}

  /** Which of these external IDs already have a saved content row. */
  exists: ContentExistenceChecker = async (externalIds) => {
    if (externalIds.length === 0) {
      return new Set();
    }

    const { results } = await this.userIntegrationContentService.readMany({
      caller: systemCaller('the poller, looking up content it already synced'),
      inUserIntegrationIds: [this.userIntegrationId],
      inExternalIds: externalIds,
    });

    return new Set(results.map((result) => result.externalId));
  };

  /** The latest saved state for each of these external IDs, if any. */
  readStates: ContentStateReader = async (externalIds) => {
    const latest =
      await this.userIntegrationContentService.readLatestByExternalIds({
        userIntegrationId: this.userIntegrationId,
        externalIds,
      });

    const states = new Map<string, ContentState>();
    for (const [externalId, record] of latest.entries()) {
      states.set(externalId, {
        externalId,
        externalTimestamp: record.externalTimestamp,
        createdAt: record.createdAt,
        content: record.content,
        searchableText: record.searchableText,
      });
    }

    return states;
  };

  /** All currently-known externalIds starting with `prefix`, for delete-by-listing detection. */
  knownExternalIdsByPrefix: KnownExternalIdsReader = async (prefix) => {
    return this.userIntegrationContentService.readKnownExternalIdsByPrefix({
      userIntegrationId: this.userIntegrationId,
      prefix,
    });
  };
}
