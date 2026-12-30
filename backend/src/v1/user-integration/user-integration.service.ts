import { Inject, Injectable, forwardRef } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, In, Repository, SelectQueryBuilder } from 'typeorm';
import { uuidv7 } from 'uuidv7';

import {
  BaseReadManyInput,
  applyBaseReadManyFilters,
  isAscending,
} from '../../common/service/input';
import { escapeLike, isUserIntegrationSortKey } from './user-integration.sort';

import {
  CustomLoggerService,
  LogContext,
} from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';
import { IntegrationLoaderService } from '../../common/integration-loader/integration-loader.service';
import {
  getCredentialVisibility,
  isRedactedField,
} from './credential-visibility';
import { UserIntegrationContentService } from '../user-integration-content/user-integration-content.service';
import { IntegrationConfigService } from '../integration-config/integration-config.service';
import { UserIntegrationEmbeddingConfigService } from '../user-integration-embedding-config/user-integration-embedding-config.service';
import {
  OAUTH_REDIRECT_BASE_URL,
  FRONTEND_URL,
} from '../../common/config/secrets';

import {
  UserIntegrationEntity,
  UserIntegrationSyncStatus,
} from './entities/user-integration.entity';

import {
  UserIntegrationNotFoundError,
  UserIntegrationOAuthNotSupportedError,
  UserIntegrationDomainNotFoundError,
} from './user-integration.error';

import { userIntegrationLogs } from './user-integration.log';
import { userIntegrationRecipe } from './user-integration.permission';
import {
  Caller,
  organizationFor,
  systemCaller,
} from '../../common/permission/caller';
import { assertWrite, secure } from '../../common/permission/secure';

// Domain Types

export interface UserIntegration {
  id: string;
  userId: string;
  // The organization it's in (Trello ejNdM3Ei)
  organizationId: string;
  integrationDomain: string;
  name: string | null;
  // Full credentials on the internal/polling path (includeCredentials).
  // Otherwise the public view (m63qIzLZ): declared, non-redacted fields only
  // - never pass this view to an integration.
  credentials?: Record<string, any>;
  // Public path only: redacted fields (password / "redacted": true) that
  // hold a value.
  redacted?: string[];
  config: Record<string, any>;
  lastSyncAt: Date | null;
  nextSyncAt: Date | null;
  syncState: Record<string, any>;
  syncStatus: UserIntegrationSyncStatus;
  pollIntervalMinutes: number;
  createdAt: Date;
  updatedAt: Date;
}

// inputs

export interface UserIntegrationCreateOneInput {
  caller: Caller;
  userId: string;
  // The organization it goes in. A user caller's is the one the request
  // runs in; system callers (the OAuth callback, the CLI) name it.
  organizationId?: string;
  integrationDomain: string;
  name?: string;
  credentials: Record<string, any>;
  config?: Record<string, any>;
  pollIntervalMinutes?: number;
}

export interface UserIntegrationReadManyInput extends BaseReadManyInput {
  caller: Caller;
  inUserIds?: string[];
  ninUserIds?: string[];
  integrationDomain?: string;
  syncStatus?: UserIntegrationSyncStatus;
  includeCredentials?: boolean;
  q?: string;
}

export interface UserIntegrationReadOneInput {
  caller: Caller;
  id: string;
}

export interface UserIntegrationUpdateOneInput {
  caller: Caller;
  id: string;
  integrationDomain?: string;
  name?: string | null;
  credentials?: Record<string, any>;
  config?: Record<string, any>;
  lastSyncAt?: Date | null;
  nextSyncAt?: Date | null;
  syncState?: Record<string, any>;
  syncStatus?: UserIntegrationSyncStatus;
  pollIntervalMinutes?: number;
}

export interface UserIntegrationDeleteOneInput {
  caller: Caller;
  id: string;
}

// outputs

export interface UserIntegrationReadManyOutput {
  total: number;
  results: UserIntegration[];
}

// The OAuth callback acts for the user who started authorize(), which
// already checked their grant; the state token in their session ties the
// two together, and the reauth path checks they own the integration.
const OAUTH_CALLBACK = systemCaller(
  'the OAuth callback, for the user who started authorize',
);

// Service

@Injectable()
export class UserIntegrationService {
  constructor(
    @InjectRepository(UserIntegrationEntity)
    private readonly userIntegrationRepository: Repository<UserIntegrationEntity>,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
    private readonly integrationLoaderService: IntegrationLoaderService,
    private readonly userIntegrationContentService: UserIntegrationContentService,
    private readonly integrationConfigService: IntegrationConfigService,
    // forwardRef: UserIntegrationEmbeddingConfigService also depends on this
    // service (ownership checks), and createOne below calls back into it to
    // attach always-apply embedding configs.
    @Inject(forwardRef(() => UserIntegrationEmbeddingConfigService))
    private readonly userIntegrationEmbeddingConfigService: UserIntegrationEmbeddingConfigService,
  ) {}

  /**
   * Convert UserIntegrationEntity to UserIntegration domain object
   * Excludes sensitive credentials from the returned object
   * @param entity - The user integration entity from database
   * @returns Plain user integration object matching UserIntegration interface
   */
  /**
   * Orders a readMany query. Only keys from USER_INTEGRATION_SORT_KEYS are
   * used, each mapped to a fixed expression; anything else gets the default,
   * newest first. The id breaks ties, so paging never repeats or skips a row.
   */
  private applyReadManyOrder(
    queryBuilder: SelectQueryBuilder<UserIntegrationEntity>,
    values: UserIntegrationReadManyInput,
  ): void {
    const sortKey = isUserIntegrationSortKey(values.sortKey)
      ? values.sortKey
      : undefined;
    if (!sortKey) {
      queryBuilder
        .orderBy('user_integration.createdAt', 'DESC')
        .addOrderBy('user_integration.id', 'DESC');
      return;
    }
    const order =
      values.sortValue === undefined || isAscending(values.sortValue)
        ? 'ASC'
        : 'DESC';

    if (sortKey === 'name') {
      // The name the app shows: the integration's own name, or its
      // integration's catalog name when it has none
      const catalog = Object.values(this.integrationLoaderService.getAll());
      const parameters: Record<string, string> = {};
      const cases = catalog.map(({ manifest }, index) => {
        parameters[`sortDomain${index}`] = manifest.domain;
        parameters[`sortName${index}`] = manifest.name ?? manifest.domain;
        return `WHEN :sortDomain${index} THEN CAST(:sortName${index} AS text)`;
      });
      const catalogName = cases.length
        ? `CASE user_integration.integration_domain ${cases.join(' ')} ELSE user_integration.integration_domain END`
        : 'user_integration.integration_domain';
      queryBuilder
        .addSelect(
          `LOWER(COALESCE(NULLIF(user_integration.name, ''), ${catalogName}))`,
          'sort_name',
        )
        .setParameters(parameters)
        .orderBy('sort_name', order)
        .addOrderBy('user_integration.id', order);
      return;
    }

    queryBuilder
      .orderBy(`user_integration.${sortKey}`, order, 'NULLS LAST')
      .addOrderBy('user_integration.id', order);
  }

  private toUserIntegration(
    entity: UserIntegrationEntity,
    options?: { includeCredentials?: boolean },
  ): UserIntegration {
    const domainObject: UserIntegration = {
      id: entity.id,
      userId: entity.userId,
      organizationId: entity.organizationId,
      integrationDomain: entity.integrationDomain,
      name: entity.name,
      config: entity.config,
      lastSyncAt: entity.lastSyncAt,
      nextSyncAt: entity.nextSyncAt,
      syncState: entity.syncState,
      syncStatus: entity.syncStatus,
      pollIntervalMinutes: entity.pollIntervalMinutes,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };

    if (options?.includeCredentials) {
      domainObject.credentials = entity.credentials;
    } else {
      const visibility = getCredentialVisibility(
        this.integrationLoaderService.getControlFlow(entity.integrationDomain),
        entity.credentials,
      );
      domainObject.credentials = visibility.credentials;
      domainObject.redacted = visibility.redacted;
    }

    return domainObject;
  }

  // Declared, non-secret fields: the ones a blank value clears
  private clearableCredentialFields(integrationDomain: string): Set<string> {
    const controlFlow =
      this.integrationLoaderService.getControlFlow(integrationDomain);
    const names = new Set<string>();
    if (!Array.isArray(controlFlow)) {
      return names;
    }
    for (const field of controlFlow) {
      if (
        field &&
        typeof field === 'object' &&
        typeof field.name === 'string' &&
        field.type !== 'link' &&
        !isRedactedField(field)
      ) {
        names.add(field.name);
      }
    }
    return names;
  }

  private extractPollIntervalMinutes(
    credentials: Record<string, any> | undefined,
  ): { pollIntervalMinutes?: number; credentials: Record<string, any> } {
    const normalized = { ...(credentials || {}) };
    const rawValue = normalized.pollIntervalMinutes;
    if (rawValue !== undefined) {
      delete normalized.pollIntervalMinutes;
      const parsed = Number(rawValue);
      if (Number.isInteger(parsed) && parsed >= 5 && parsed <= 1440) {
        return { pollIntervalMinutes: parsed, credentials: normalized };
      }
    }
    return { credentials: normalized };
  }

  /**
   * Create a new user integration
   *
   * No uniqueness check on (userId, integrationDomain) - a user can have
   * multiple integrations of the same domain (e.g. several crawlers
   * pointed at different sites). See
   * migrations/1770200000000-drop-user-integration-domain-uniqueness.ts.
   * @param values - Input parameters including userId, integrationDomain, credentials, etc.
   * @returns The created user integration domain object
   */
  async createOne(
    values: UserIntegrationCreateOneInput,
  ): Promise<UserIntegration> {
    const context = {
      module: 'UserIntegrationService',
      method: 'createOne',
      ...this.contextService.getLoggingContext(),
      userId: values.userId,
      integrationDomain: values.integrationDomain,
    };

    this.logger.logWithContext(
      userIntegrationLogs.createOneStarting.replace({
        userId: values.userId,
        integrationDomain: values.integrationDomain,
      }),
      context,
    );

    // Reject creation for an integrationDomain that isn't a registered
    // integration plugin (khjI4t4g). The OAuth create path already validates
    // the domain via the loaded manifest; this covers the direct POST path.
    if (!this.integrationLoaderService.get(values.integrationDomain)) {
      throw new UserIntegrationDomainNotFoundError(values.integrationDomain);
    }

    const organizationId = organizationFor(
      values.caller,
      values.organizationId,
    );

    await assertWrite(
      this.userIntegrationRepository.manager,
      userIntegrationRecipe,
      'createOne',
      values.caller,
      { userId: values.userId, organizationId },
    );

    try {
      const now = new Date();
      const extracted = this.extractPollIntervalMinutes(values.credentials);
      const pollIntervalMinutes =
        values.pollIntervalMinutes || extracted.pollIntervalMinutes || 15;

      const userIntegration = this.userIntegrationRepository.create({
        userId: values.userId,
        organizationId,
        integrationDomain: values.integrationDomain,
        name: values.name || null,
        credentials: extracted.credentials,
        config: values.config || {},
        pollIntervalMinutes,
        syncStatus: UserIntegrationSyncStatus.ACTIVE,
        lastSyncAt: null,
        nextSyncAt: now, // Initialize to now - will be picked up immediately by scheduler
      });

      const savedUserIntegration =
        await this.userIntegrationRepository.save(userIntegration);

      this.logger.logWithContext(
        userIntegrationLogs.createOneComplete.replace({
          id: savedUserIntegration.id,
          userId: values.userId,
          integrationDomain: values.integrationDomain,
        }),
        { ...context, id: savedUserIntegration.id },
      );

      // Attach every embedding config the user marked Always Apply, so the
      // new integration's content gets embedded without attaching by hand.
      // Every creation path (HTTP, OAuth callback, CLI) comes through here.
      // Best effort - the integration exists now, so a failure here is
      // logged rather than failing the create (see attachAlwaysApplyConfigs).
      await this.attachAlwaysApplyEmbeddingConfigs(savedUserIntegration, {
        ...context,
        id: savedUserIntegration.id,
      });

      return this.toUserIntegration(savedUserIntegration);
    } catch (error) {
      this.logger.errorWithContext(
        userIntegrationLogs.createOneUnexpectedError.replace({
          userId: values.userId,
          integrationDomain: values.integrationDomain,
          error: error instanceof Error ? error.message : String(error),
        }),
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );
      throw error;
    }
  }

  private async attachAlwaysApplyEmbeddingConfigs(
    userIntegration: UserIntegrationEntity,
    context: LogContext,
  ): Promise<void> {
    try {
      await this.userIntegrationEmbeddingConfigService.attachAlwaysApplyConfigs(
        userIntegration.userId,
        userIntegration.organizationId,
        userIntegration.id,
      );
    } catch (error) {
      this.logger.errorWithContext(
        userIntegrationLogs.createOneAttachAlwaysApplyFailed.replace({
          id: userIntegration.id,
          error: error instanceof Error ? error.message : String(error),
        }),
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );
    }
  }

  /**
   * Read multiple user integrations with optional filtering and pagination
   * @param values - Input parameters including optional filters and pagination
   * @returns Object containing total count and array of user integration domain objects
   */
  async readMany(
    values: UserIntegrationReadManyInput,
  ): Promise<UserIntegrationReadManyOutput> {
    const context = {
      module: 'UserIntegrationService',
      method: 'readMany',
      ...this.contextService.getLoggingContext(),
    };

    this.logger.logWithContext(userIntegrationLogs.readManyStarting, context);

    try {
      const queryBuilder =
        this.userIntegrationRepository.createQueryBuilder('user_integration');

      applyBaseReadManyFilters(queryBuilder, values);

      // Only the integrations this caller's grants reach
      secure(queryBuilder, userIntegrationRecipe, 'readMany', values.caller);

      if (values.inUserIds?.length) {
        queryBuilder.andWhere('user_integration.userId IN (:...inUserIds)', {
          inUserIds: values.inUserIds,
        });
      }

      if (values.ninUserIds?.length) {
        queryBuilder.andWhere(
          'user_integration.userId NOT IN (:...ninUserIds)',
          {
            ninUserIds: values.ninUserIds,
          },
        );
      }

      if (values.integrationDomain) {
        queryBuilder.andWhere(
          'user_integration.integrationDomain = :integrationDomain',
          {
            integrationDomain: values.integrationDomain,
          },
        );
      }

      if (values.syncStatus) {
        queryBuilder.andWhere('user_integration.syncStatus = :syncStatus', {
          syncStatus: values.syncStatus,
        });
      }

      const search = values.q?.trim();
      if (search) {
        const pattern = `%${escapeLike(search)}%`;
        const needle = search.toLowerCase();
        // Integrations whose catalog name matches, e.g. "mail" finds Gmail
        // even when the user named theirs "Work"
        const catalogDomains = Object.values(
          this.integrationLoaderService.getAll(),
        )
          .filter(({ manifest }) => {
            return manifest.name?.toLowerCase().includes(needle);
          })
          .map(({ manifest }) => {
            return manifest.domain;
          });
        queryBuilder.andWhere(
          new Brackets((where) => {
            where
              .where('user_integration.name ILIKE :pattern', { pattern })
              .orWhere('user_integration.integrationDomain ILIKE :pattern', {
                pattern,
              });
            if (catalogDomains.length > 0) {
              where.orWhere(
                'user_integration.integrationDomain IN (:...catalogDomains)',
                { catalogDomains },
              );
            }
          }),
        );
      }

      const total = await queryBuilder.getCount();

      this.applyReadManyOrder(queryBuilder, values);

      if (values.skip) {
        queryBuilder.skip(values.skip);
      }
      if (values.limit) {
        queryBuilder.take(values.limit);
      }

      const entities = await queryBuilder.getMany();
      const results = entities.map((entity) =>
        this.toUserIntegration(entity, {
          includeCredentials: values.includeCredentials,
        }),
      );

      this.logger.logWithContext(
        userIntegrationLogs.readManyComplete.replace({
          total: total.toString(),
          returned: results.length.toString(),
        }),
        { ...context, total, returned: results.length },
      );

      return {
        total,
        results,
      };
    } catch (error) {
      this.logger.errorWithContext(
        userIntegrationLogs.readManyUnexpectedError.replace({
          error: error instanceof Error ? error.message : String(error),
        }),
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );
      throw error;
    }
  }

  /**
   * Read one user integration for polling system
   *
   * This method is used by the polling system and credential refresh system
   * to access integrations with credentials. It bypasses user-based filtering
   * since the polling system operates on all integrations regardless of ownership.
   *
   * @param id - User integration UUID
   * @returns User integration with credentials included
   * @throws {UserIntegrationNotFoundError} When user integration is not found
   */
  async readOnePolling(id: string): Promise<UserIntegration> {
    const context = {
      module: 'UserIntegrationService',
      method: 'readOnePolling',
      ...this.contextService.getLoggingContext(),
      id,
    };

    this.logger.logWithContext(
      userIntegrationLogs.readOneStarting.replace({ id }),
      context,
    );

    try {
      const entity = await this.userIntegrationRepository.findOne({
        where: { id },
      });

      if (!entity) {
        this.logger.errorWithContext(
          userIntegrationLogs.readOneNotFoundError.replace({ id }),
          '',
          context,
        );
        throw new UserIntegrationNotFoundError(id);
      }

      this.logger.logWithContext(
        userIntegrationLogs.readOneComplete.replace({
          id,
          userId: entity.userId,
          integrationDomain: entity.integrationDomain,
        }),
        {
          ...context,
          userId: entity.userId,
          integrationDomain: entity.integrationDomain,
        },
      );

      return this.toUserIntegration(entity, { includeCredentials: true });
    } catch (error) {
      if (!(error instanceof UserIntegrationNotFoundError)) {
        this.logger.errorWithContext(
          userIntegrationLogs.readOneUnexpectedError.replace({
            id,
            error: error instanceof Error ? error.message : String(error),
          }),
          error instanceof Error ? error.stack || '' : String(error),
          context,
        );
      }
      throw error;
    }
  }

  /**
   * Read user integrations due for polling
   *
   * Encapsulates the polling scheduler's query logic. Returns all active integrations
   * that haven't actually completed a sync recently - lastSyncAt is NULL or older
   * than that integration's own pollIntervalMinutes - limited to 100 results.
   * Includes credentials for OAuth refresh and polling operations.
   *
   * @returns List of user integrations ready for polling
   */
  async readManyPolling(): Promise<UserIntegration[]> {
    const context = {
      module: 'UserIntegrationService',
      method: 'readManyPolling',
      ...this.contextService.getLoggingContext(),
    };

    this.logger.logWithContext(
      'Finding user integrations due for polling',
      context,
    );

    try {
      // Deliberately a single, self-contained query rather than routed
      // through the generic readMany()/filter pipeline used by the public
      // paginated list endpoint - this is the entire "is it due?" rule, and
      // it should be possible to read it in one place and know it's correct.
      //
      // "Due" = hasn't completed a sync within its own pollIntervalMinutes
      // (or has never synced at all). NOT based on a pre-committed future
      // timestamp (the old nextSyncAt approach) - that could get bumped
      // forward every cron tick regardless of whether a sync actually
      // completed, silently masking integrations that were permanently stuck.
      const entities = await this.userIntegrationRepository
        .createQueryBuilder('user_integration')
        // Poll ACTIVE and ERROR integrations. ERROR is included so a poll
        // that failed last cycle keeps retrying and self-clears back to
        // ACTIVE on the next success (see PollingService.updateLastSyncAt) -
        // the ERROR flag is for visibility, not a stop. PAUSED and
        // REAUTH_REQUIRED are deliberately excluded (they need user action).
        .where('user_integration.syncStatus IN (:...syncStatuses)', {
          syncStatuses: [
            UserIntegrationSyncStatus.ACTIVE,
            UserIntegrationSyncStatus.ERROR,
          ],
        })
        .andWhere(
          `(
            user_integration.lastSyncAt IS NULL
            OR user_integration.lastSyncAt <= NOW() - (user_integration.pollIntervalMinutes * INTERVAL '1 minute')
          )`,
        )
        // ...and no sync started within that interval either. lastSyncAt is
        // only set once a sync saves something, which for a new integration
        // can be a minute or more after its first start, so without this
        // the next tick started a second, overlapping sync (Trello
        // 3zn3wFSV). Bounded by the interval, so a stuck sync can't hide an
        // integration for longer than a missed one could.
        .andWhere(
          `NOT EXISTS (
            SELECT 1 FROM user_integration_content_task started
            WHERE started.user_integration_id = user_integration.id
              AND started.task_type = 'start'
              AND started.created_at > NOW() - (user_integration.pollIntervalMinutes * INTERVAL '1 minute')
          )`,
        )
        // Never-synced and most-overdue integrations first.
        .orderBy('user_integration.lastSyncAt', 'ASC', 'NULLS FIRST')
        .limit(100)
        .getMany();

      const results = entities.map((entity) =>
        this.toUserIntegration(entity, { includeCredentials: true }),
      );

      this.logger.logWithContext(
        `Found ${results.length} user integrations due for polling`,
        { ...context, count: results.length },
      );

      return results;
    } catch (error) {
      this.logger.errorWithContext(
        'Error finding integrations due for polling',
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );
      throw error;
    }
  }

  /**
   * Ids of every live integration owned by these users: the content an
   * organization's members search (Trello Is7LcIGz).
   */
  async readIdsByUserIds(userIds: string[]): Promise<string[]> {
    if (userIds.length === 0) {
      return [];
    }
    const rows = await this.userIntegrationRepository.find({
      select: { id: true },
      where: { userId: In(userIds) },
    });
    return rows.map((row) => row.id);
  }

  /**
   * Read a single user integration by ID
   * @param values - Input containing the user integration identifier
   * @returns The user integration domain object
   * @throws {UserIntegrationNotFoundError} When user integration is not found
   */
  async readOne(values: UserIntegrationReadOneInput): Promise<UserIntegration> {
    const context = {
      module: 'UserIntegrationService',
      method: 'readOne',
      ...this.contextService.getLoggingContext(),
      id: values.id,
    };

    this.logger.logWithContext(
      userIntegrationLogs.readOneStarting.replace({ id: values.id }),
      context,
    );

    try {
      // Only an integration this caller's grants reach is found
      const entity = await secure(
        this.userIntegrationRepository
          .createQueryBuilder('user_integration')
          .where('user_integration.id = :id', { id: values.id }),
        userIntegrationRecipe,
        'readOne',
        values.caller,
      ).getOne();

      if (!entity) {
        this.logger.errorWithContext(
          userIntegrationLogs.readOneNotFoundError.replace({ id: values.id }),
          '',
          context,
        );
        throw new UserIntegrationNotFoundError(values.id);
      }

      this.logger.logWithContext(
        userIntegrationLogs.readOneComplete.replace({
          id: values.id,
          userId: entity.userId,
          integrationDomain: entity.integrationDomain,
        }),
        {
          ...context,
          userId: entity.userId,
          integrationDomain: entity.integrationDomain,
        },
      );

      return this.toUserIntegration(entity);
    } catch (error) {
      // Only log if not already logged
      if (!(error instanceof UserIntegrationNotFoundError)) {
        this.logger.errorWithContext(
          userIntegrationLogs.readOneUnexpectedError.replace({
            id: values.id,
            error: error instanceof Error ? error.message : String(error),
          }),
          error instanceof Error ? error.stack || '' : String(error),
          context,
        );
      }
      throw error;
    }
  }

  /**
   * Update a user integration by ID
   * NOTE: this is used by the credential service and is not used by the controller
   * @param values - Input containing the user integration ID and update fields
   * @returns The updated user integration domain object
   * @throws {UserIntegrationNotFoundError} When user integration is not found
   */
  async updateOne(
    values: UserIntegrationUpdateOneInput,
  ): Promise<UserIntegration> {
    const context = {
      module: 'UserIntegrationService',
      method: 'updateOne',
      ...this.contextService.getLoggingContext(),
      id: values.id,
    };

    this.logger.logWithContext(
      userIntegrationLogs.updateOneStarting.replace({ id: values.id }),
      context,
    );

    try {
      // Only an integration this caller's grants reach is found
      const entity = await secure(
        this.userIntegrationRepository
          .createQueryBuilder('user_integration')
          .where('user_integration.id = :id', { id: values.id }),
        userIntegrationRecipe,
        'updateOne',
        values.caller,
      ).getOne();

      if (!entity) {
        this.logger.errorWithContext(
          userIntegrationLogs.updateOneNotFoundError.replace({ id: values.id }),
          '',
          context,
        );
        throw new UserIntegrationNotFoundError(values.id);
      }

      if (values.integrationDomain !== undefined) {
        entity.integrationDomain = values.integrationDomain;
      }

      if (values.name !== undefined) {
        entity.name = values.name;
      }

      let effectivePollInterval = values.pollIntervalMinutes;
      if (values.credentials !== undefined) {
        const extracted = this.extractPollIntervalMinutes(values.credentials);
        // PATCH semantics: merge the provided credential fields into the
        // existing ones rather than replacing wholesale. A blank secret
        // (a password the reconfigure form never shows) keeps its current
        // value (Trello 5ts2akbI); so does a blank key the manifest doesn't
        // declare, like an OAuth token. A blank in any other field clears
        // it, so a Base Directory can be emptied again (Trello N5MRSLID).
        const clearable = this.clearableCredentialFields(
          entity.integrationDomain,
        );
        const mergedCredentials: Record<string, any> = {
          ...(entity.credentials || {}),
        };
        for (const [key, value] of Object.entries(extracted.credentials)) {
          if (value === undefined) {
            continue;
          }
          if (value === null || value === '') {
            if (clearable.has(key)) {
              mergedCredentials[key] = '';
            }
            continue;
          }
          mergedCredentials[key] = value;
        }
        entity.credentials = mergedCredentials;
        if (
          effectivePollInterval === undefined &&
          extracted.pollIntervalMinutes !== undefined
        ) {
          effectivePollInterval = extracted.pollIntervalMinutes;
        }
      }

      if (values.config !== undefined) {
        entity.config = values.config;
      }

      if (values.lastSyncAt !== undefined) {
        entity.lastSyncAt = values.lastSyncAt;
      }

      if (values.nextSyncAt !== undefined) {
        entity.nextSyncAt = values.nextSyncAt;
      }

      if (values.syncState !== undefined) {
        entity.syncState = values.syncState;
      }

      if (values.syncStatus !== undefined) {
        entity.syncStatus = values.syncStatus;
      }

      if (effectivePollInterval !== undefined) {
        entity.pollIntervalMinutes = effectivePollInterval;

        // Recalculate nextSyncAt when interval changes
        if (entity.syncStatus === UserIntegrationSyncStatus.ACTIVE) {
          const now = new Date();
          const lastSync = entity.lastSyncAt || now;
          const nextSyncAt = new Date(
            lastSync.getTime() + effectivePollInterval * 60 * 1000,
          );
          entity.nextSyncAt = nextSyncAt;
        }
      }

      const savedUserIntegration =
        await this.userIntegrationRepository.save(entity);

      this.logger.logWithContext(
        userIntegrationLogs.updateOneComplete.replace({
          id: values.id,
          userId: entity.userId,
          integrationDomain: entity.integrationDomain,
        }),
        {
          ...context,
          userId: entity.userId,
          integrationDomain: entity.integrationDomain,
        },
      );

      return this.toUserIntegration(savedUserIntegration);
    } catch (error) {
      // Only log if not already logged
      if (!(error instanceof UserIntegrationNotFoundError)) {
        this.logger.errorWithContext(
          userIntegrationLogs.updateOneUnexpectedError.replace({
            id: values.id,
            error: error instanceof Error ? error.message : String(error),
          }),
          error instanceof Error ? error.stack || '' : String(error),
          context,
        );
      }
      throw error;
    }
  }

  /**
   * Soft delete a user integration by ID
   * @param values - Input containing the user integration identifier
   * @returns void
   * @throws {UserIntegrationNotFoundError} When user integration is not found
   */
  async deleteOne(values: UserIntegrationDeleteOneInput): Promise<void> {
    const context = {
      module: 'UserIntegrationService',
      method: 'deleteOne',
      ...this.contextService.getLoggingContext(),
      id: values.id,
    };

    this.logger.logWithContext(
      userIntegrationLogs.deleteOneStarting.replace({ id: values.id }),
      context,
    );

    try {
      // Only an integration this caller's grants reach is found
      const entity = await secure(
        this.userIntegrationRepository
          .createQueryBuilder('user_integration')
          .where('user_integration.id = :id', { id: values.id }),
        userIntegrationRecipe,
        'deleteOne',
        values.caller,
      ).getOne();

      if (!entity) {
        this.logger.errorWithContext(
          userIntegrationLogs.deleteOneNotFoundError.replace({ id: values.id }),
          '',
          context,
        );
        throw new UserIntegrationNotFoundError(values.id);
      }

      await this.userIntegrationRepository.softRemove(entity);

      // Cascade: a deleted integration shouldn't leave its content (still
      // readable/searchable) or its embedding config links behind. Separate call rather than a DB-level
      // cascade since the two entities live in different modules/services.
      await this.userIntegrationContentService.softDeleteByUserIntegrationId(
        values.id,
      );
      await this.userIntegrationEmbeddingConfigService.softDeleteByUserIntegrationId(
        values.id,
      );

      this.logger.logWithContext(
        userIntegrationLogs.deleteOneComplete.replace({ id: values.id }),
        context,
      );
    } catch (error) {
      // Only log if not already logged
      if (!(error instanceof UserIntegrationNotFoundError)) {
        this.logger.errorWithContext(
          userIntegrationLogs.deleteOneUnexpectedError.replace({
            id: values.id,
            error: error instanceof Error ? error.message : String(error),
          }),
          error instanceof Error ? error.stack || '' : String(error),
          context,
        );
      }
      throw error;
    }
  }

  /**
   * Generate OAuth authorization URL and store state in session
   *
   * Initiates the OAuth authorization flow by:
   * 1. Loading the integration class and validating it supports OAuth
   * 2. Generating a unique state token for CSRF protection
   * 3. Building the OAuth redirect URI
   * 4. Storing OAuth state in session with 5 minute expiration
   * 5. Calling the integration's static generateAuthorizationUrl method
   *
   * @param integrationDomain - The domain identifier of the integration (e.g., 'gmail')
   * @param userId - The UUID of the user initiating OAuth flow
   * @param session - Express session object for storing OAuth state
   * @returns The OAuth authorization URL to redirect the user to
   * @throws {Error} When integration is not found or doesn't support OAuth
   */
  async authorize(
    caller: Caller,
    integrationDomain: string,
    userId: string,
    session: any,
    name?: string,
  ): Promise<string> {
    // Starting OAuth creates an integration for userId once it completes, so
    // it needs the same grant and owner check as createOne. It lands in the
    // organization this request runs in (Trello ejNdM3Ei).
    const organizationId = organizationFor(caller);
    await assertWrite(
      this.userIntegrationRepository.manager,
      userIntegrationRecipe,
      'authorize',
      caller,
      { userId, organizationId },
    );

    // Load integration class
    const integrationData =
      this.integrationLoaderService.get(integrationDomain);

    if (!integrationData) {
      throw new Error(`Integration "${integrationDomain}" not found`);
    }

    const IntegrationClass = integrationData.Integration;

    // Check if integration supports OAuth
    if (
      !IntegrationClass.generateAuthorizationUrl ||
      typeof IntegrationClass.generateAuthorizationUrl !== 'function'
    ) {
      throw new UserIntegrationOAuthNotSupportedError(integrationDomain);
    }

    // Generate state token for CSRF protection
    const state = uuidv7();

    // Build redirect URI
    const redirectUri = `${OAUTH_REDIRECT_BASE_URL}/v1/user-integration/oauth/${integrationDomain}/callback`;

    // Store OAuth state in session with 5 minute expiration
    session.oauth = {
      state,
      integration: integrationDomain,
      userId,
      // The provider's redirect URI is fixed, so the session is the only
      // way the callback knows which organization this was started in
      organizationId,
      // Optional user-supplied name, applied to the new integration in the
      // callback (see createOne below).
      name: name || null,
      expiresAt: Date.now() + 5 * 60 * 1000, // 5 minutes
    };

    // Resolve the user's per-integration-type config (Trello X3rgINAD) and pass
    // it to the integration's static OAuth method. Gmail reads its Google OAuth
    // clientId/clientSecret from here (and errors if unset); integrations still
    // on the legacy env-based flow ignore the extra argument.
    const integrationConfig =
      await this.integrationConfigService.getCredentialsForInjection(
        userId,
        organizationId,
        integrationDomain,
      );

    // Generate and return authorization URL
    const authUrl = IntegrationClass.generateAuthorizationUrl(
      redirectUri,
      state,
      integrationConfig,
    );

    return authUrl;
  }

  /**
   * Handle OAuth callback and complete the authorization flow
   *
   * Processes the OAuth provider's callback by:
   * 1. Validating OAuth state exists in session and hasn't expired
   * 2. Verifying state token matches (CSRF protection)
   * 3. Validating integration matches the one that initiated flow
   * 4. Loading the integration class and validating OAuth support
   * 5. Exchanging authorization code for access/refresh tokens
   * 6. Validating and structuring the tokens via integration's validateTokens method
   * 7. Saving credentials to database with ACTIVE status
   * 8. Clearing OAuth session data
   *
   * All errors are caught and converted to redirect URLs with appropriate error reasons.
   * The frontend URL is determined from the FRONTEND_URL environment variable.
   *
   * @param integrationDomain - The domain identifier of the integration (e.g., 'gmail')
   * @param code - The authorization code returned by the OAuth provider
   * @param state - The state token for CSRF validation
   * @param session - Express session object containing OAuth state
   * @returns Object containing success status and redirect URL for the frontend
   * @returns result.success - Whether the OAuth flow completed successfully
   * @returns result.redirectUrl - The URL to redirect the user to (success or error page)
   * @returns result.error - Optional error message if success is false
   */
  // Whether someone is (still) a member of an organization
  private async isMember(
    userId: string,
    organizationId: string,
  ): Promise<boolean> {
    const [row] = await this.userIntegrationRepository.manager.query(
      'SELECT 1 FROM organization_user WHERE user_id = $1 AND organization_id = $2',
      [userId, organizationId],
    );
    return !!row;
  }

  async callback(
    integrationDomain: string,
    code: string,
    state: string,
    session: any,
  ): Promise<{ success: boolean; redirectUrl: string; error?: string }> {
    const frontendUrl = FRONTEND_URL;
    // Back to the page in the organization the flow started in (Trello
    // ejNdM3Ei), when the session still says which one that was
    const organizationId: string | undefined = session.oauth?.organizationId;
    const inOrganization = (route: string) =>
      organizationId ? `${route}?organizationId=${organizationId}` : route;

    try {
      // Validate session has OAuth data
      if (!session.oauth) {
        return {
          success: false,
          redirectUrl: `${frontendUrl}/?error=true&message=${encodeURIComponent('OAuth session expired. Please try again.')}#${inOrganization('/integration')}`,
          error: 'OAuth session not found',
        };
      }

      // Validate state matches
      if (session.oauth.state !== state) {
        return {
          success: false,
          redirectUrl: `${frontendUrl}/?error=true&message=${encodeURIComponent('Invalid OAuth state. Please try again.')}#${inOrganization('/integration')}`,
          error: 'State validation failed',
        };
      }

      // Validate session hasn't expired
      if (Date.now() > session.oauth.expiresAt) {
        return {
          success: false,
          redirectUrl: `${frontendUrl}/?error=true&message=${encodeURIComponent('OAuth session expired. Please try again.')}#${inOrganization('/integration')}`,
          error: 'OAuth session expired',
        };
      }

      // Validate integration matches
      if (session.oauth.integration !== integrationDomain) {
        return {
          success: false,
          redirectUrl: `${frontendUrl}/?error=true&message=${encodeURIComponent('Integration mismatch. Please try again.')}#${inOrganization('/integration')}`,
          error: 'Integration mismatch',
        };
      }

      // Load integration class
      const integrationData =
        this.integrationLoaderService.get(integrationDomain);

      if (!integrationData) {
        return {
          success: false,
          redirectUrl: `${frontendUrl}/?error=true&message=${encodeURIComponent('Integration not found. Please contact support.')}#${inOrganization('/integration')}`,
          error: `Integration "${integrationDomain}" not found`,
        };
      }

      const IntegrationClass = integrationData.Integration;
      const manifest = integrationData.manifest;

      // Check if integration supports OAuth
      if (
        typeof IntegrationClass.exchangeCodeForTokens !== 'function' ||
        typeof IntegrationClass.validateTokens !== 'function'
      ) {
        return {
          success: false,
          redirectUrl: `${frontendUrl}/?error=true&message=${encodeURIComponent('This integration does not support OAuth.')}#${inOrganization('/integration')}`,
          error: `Integration "${integrationDomain}" does not support OAuth`,
        };
      }

      // Build redirect URI (must match the one used in authorization)
      const redirectUri = `${OAUTH_REDIRECT_BASE_URL}/v1/user-integration/oauth/${integrationDomain}/callback`;

      // Resolve the user's per-integration-type config (Trello X3rgINAD) so the
      // integration's static token exchange can use it (Gmail reads its Google
      // OAuth clientId/clientSecret from here; legacy env-based integrations
      // ignore the extra argument).
      // Still a member of the organization the flow started in
      if (
        !organizationId ||
        !(await this.isMember(session.oauth.userId, organizationId))
      ) {
        return {
          success: false,
          redirectUrl: `${frontendUrl}/?error=true&message=${encodeURIComponent("You're not a member of this organization.")}#/integration`,
          error: 'Not a member of the organization the flow started in',
        };
      }

      const integrationConfig =
        await this.integrationConfigService.getCredentialsForInjection(
          session.oauth.userId,
          organizationId,
          integrationDomain,
        );

      // Exchange code for tokens
      const rawTokens = await IntegrationClass.exchangeCodeForTokens(
        code,
        redirectUri,
        integrationConfig,
      );

      // Validate and structure tokens
      const credentials = IntegrationClass.validateTokens(rawTokens);

      // Check if this is a reauth flow
      const userIntegrationId = session.oauth.userIntegrationId;

      if (userIntegrationId) {
        // REAUTH FLOW: Update existing integration

        // Verify the integration exists and user owns it
        const existingIntegration = await this.readOne({
          caller: OAUTH_CALLBACK,
          id: userIntegrationId,
        });

        if (
          existingIntegration.userId !== session.oauth.userId ||
          existingIntegration.organizationId !== organizationId
        ) {
          return {
            success: false,
            redirectUrl: `${frontendUrl}/?error=true&message=${encodeURIComponent('Unauthorized: You do not own this integration.')}#${inOrganization('/integration')}`,
            error: 'User does not own this integration',
          };
        }

        // Update credentials and reset syncStatus to ACTIVE
        await this.updateOne({
          caller: OAUTH_CALLBACK,
          id: userIntegrationId,
          credentials,
          syncStatus: UserIntegrationSyncStatus.ACTIVE,
        });

        // Clear OAuth session data
        delete session.oauth;

        return {
          success: true,
          redirectUrl: `${frontendUrl}/?success=true&message=${encodeURIComponent(`${integrationDomain} integration re-authenticated successfully`)}#${inOrganization(`/user-integration/${userIntegrationId}`)}`,
        };
      } else {
        // NEW INTEGRATION FLOW: Create new integration

        // Save integration to database
        const userIntegration = await this.createOne({
          caller: OAUTH_CALLBACK,
          userId: session.oauth.userId,
          organizationId,
          integrationDomain: manifest.domain,
          credentials,
          // Optional name captured in the Add dialog and threaded through the
          // OAuth session (undefined when not provided).
          name: session.oauth.name || undefined,
        });

        // Clear OAuth session data
        delete session.oauth;

        return {
          success: true,
          redirectUrl: `${frontendUrl}/?success=true&message=${encodeURIComponent(`${integrationDomain} integration added successfully`)}#${inOrganization(`/user-integration/${userIntegration.id}`)}`,
        };
      }
    } catch (error: any) {
      this.logger.errorWithContext(
        userIntegrationLogs.callbackUnexpectedError.replace({
          integrationDomain,
          error: error instanceof Error ? error.message : String(error),
        }),
        error instanceof Error ? error.stack || '' : String(error),
        {
          module: 'UserIntegrationService',
          method: 'callback',
          ...this.contextService.getLoggingContext(),
          integrationDomain,
        },
      );

      // Clear OAuth session data on error
      if (session.oauth) {
        delete session.oauth;
      }

      return {
        success: false,
        redirectUrl: `${frontendUrl}/?error=true&message=${encodeURIComponent('Authorization failed. Please try again.')}#${inOrganization('/integration')}`,
        error: error.message || 'Token exchange failed',
      };
    }
  }
}
