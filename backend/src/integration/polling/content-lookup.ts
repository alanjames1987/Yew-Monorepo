import {
  ContentExistenceChecker,
  ContentState,
  ContentStateReader,
} from '../_base/main';

import { UserIntegrationContentService } from '../../v1/user-integration-content/user-integration-content.service';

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
}
