import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import { EmbeddingConfigService } from '../embedding-config/embedding-config.service';
import { EmbeddingConfigNotFoundError } from '../embedding-config/embedding-config.error';
import { RagConfigService } from '../rag-config/rag-config.service';
import { RagConfigNotFoundError } from '../rag-config/rag-config.error';
import { AgentConfigService } from '../agent-config/agent-config.service';
import { AgentConfigNotFoundError } from '../agent-config/agent-config.error';
import { RerankConfigService } from '../rerank-config/rerank-config.service';
import { RerankConfigNotFoundError } from '../rerank-config/rerank-config.error';
import { CitationConfigService } from '../citation-config/citation-config.service';
import { CitationConfigNotFoundError } from '../citation-config/citation-config.error';

import { UserSettingEntity } from './entities/user-setting.entity';
import {
  UserSettingConfigNotFoundError,
  UserSettingUserNotFoundError,
} from './user-setting.error';
import { userSettingLogs } from './user-setting.log';
import {
  Caller,
  actingUserId,
  organizationFor,
} from '../../common/permission/caller';
import { reachableUserIds, secure } from '../../common/permission/secure';
import { userSettingRecipe } from './user-setting.permission';

// Domain types

export interface UserSetting {
  id: string;
  userId: string;
  defaultSearchEmbeddingConfigId: string | null;
  defaultRagConfigId: string | null;
  defaultAgentConfigId: string | null;
  defaultRerankConfigId: string | null;
  defaultCitationConfigId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

// Every field is optional. Omitted (undefined) leaves the current value
// untouched; an explicit null clears that default.
export interface UserSettingUpdateOneInput {
  caller: Caller;
  // Someone else's settings, for an admin (Trello 8rgMr2wW); omitted for
  // your own
  userId?: string;
  defaultSearchEmbeddingConfigId?: string | null;
  defaultRagConfigId?: string | null;
  defaultAgentConfigId?: string | null;
  defaultRerankConfigId?: string | null;
  defaultCitationConfigId?: string | null;
}

// Service
//
// Scoped to user_setting itself: read (lazily get-or-create the singleton
// row) and update the per-config defaults. Resolving a default into an
// effective config for a given search/summary/agent request is a separate
// concern wired into those pipelines, not here.

@Injectable()
export class UserSettingService {
  constructor(
    @InjectRepository(UserSettingEntity)
    private readonly userSettingRepository: Repository<UserSettingEntity>,
    private readonly embeddingConfigService: EmbeddingConfigService,
    private readonly ragConfigService: RagConfigService,
    private readonly agentConfigService: AgentConfigService,
    private readonly rerankConfigService: RerankConfigService,
    private readonly citationConfigService: CitationConfigService,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

  private toUserSetting(entity: UserSettingEntity): UserSetting {
    return {
      id: entity.id,
      userId: entity.userId,
      defaultSearchEmbeddingConfigId: entity.defaultSearchEmbeddingConfigId,
      defaultRagConfigId: entity.defaultRagConfigId,
      defaultAgentConfigId: entity.defaultAgentConfigId,
      defaultRerankConfigId: entity.defaultRerankConfigId,
      defaultCitationConfigId: entity.defaultCitationConfigId,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }

  // Lazily get-or-create the singleton row. A user always has conceptual
  // settings; the row just doesn't exist until first touched.
  //
  // The recipe's `own` rule narrows the read to the caller's own row, so a
  // caller only ever gets their own settings.
  private async getOrCreateEntity(
    caller: Caller,
    method: 'read' | 'updateOne' | 'readForUser' | 'updateOneForUser',
    userId: string = actingUserId(caller),
  ): Promise<UserSettingEntity> {
    // Someone else's: only if the caller's grants reach them, even before
    // their row exists
    if (method === 'readForUser' || method === 'updateOneForUser') {
      const reachable = await reachableUserIds(
        this.userSettingRepository.manager,
        caller,
        userSettingRecipe,
        method,
      );
      if (!reachable.includes(userId)) {
        throw new UserSettingUserNotFoundError(userId);
      }
    }
    const findOwn = () =>
      secure(
        this.userSettingRepository
          .createQueryBuilder('user_setting')
          .where('user_setting.userId = :userId', { userId }),
        userSettingRecipe,
        method,
        caller,
      ).getOne();

    const existing = await findOwn();
    if (existing) {
      return existing;
    }

    // Settings are per organization (Trello ejNdM3Ei): their defaults point
    // at that organization's configs
    const created = this.userSettingRepository.create({
      userId,
      organizationId: organizationFor(caller),
      defaultSearchEmbeddingConfigId: null,
      defaultRagConfigId: null,
      defaultAgentConfigId: null,
      defaultRerankConfigId: null,
      defaultCitationConfigId: null,
    });

    // The unique constraint on (user_id, organization_id) makes this race-safe: if two
    // concurrent requests both insert, one wins and the other hits a unique
    // violation - re-read and use the winner's row.
    try {
      return await this.userSettingRepository.save(created);
    } catch (error) {
      const fallback = await findOwn();
      if (fallback) {
        return fallback;
      }
      throw error;
    }
  }

  /**
   * Someone's settings: your own, or with `userId` someone else's, for an
   * admin choosing their configs (Trello 8rgMr2wW).
   */
  async read(caller: Caller, forUserId?: string): Promise<UserSetting> {
    if (forUserId && forUserId !== actingUserId(caller)) {
      return this.readForUser(caller, forUserId);
    }
    return this.readAs(caller, actingUserId(caller), 'read');
  }

  /** Someone else's settings, for an admin choosing their configs. */
  async readForUser(caller: Caller, userId: string): Promise<UserSetting> {
    return this.readAs(caller, userId, 'readForUser');
  }

  private async readAs(
    caller: Caller,
    userId: string,
    method: 'read' | 'readForUser',
  ): Promise<UserSetting> {
    const context = {
      module: 'UserSettingService',
      method: 'read',
      ...this.contextService.getLoggingContext(),
      userId,
    };

    this.logger.logWithContext(
      userSettingLogs.readStarting.replace({ userId }),
      context,
    );

    const entity = await this.getOrCreateEntity(caller, method, userId);

    this.logger.logWithContext(
      userSettingLogs.readComplete.replace({ userId }),
      context,
    );

    return this.toUserSetting(entity);
  }

  async updateOne(values: UserSettingUpdateOneInput): Promise<UserSetting> {
    if (values.userId && values.userId !== actingUserId(values.caller)) {
      return this.updateOneForUser({ ...values, userId: values.userId });
    }
    return this.updateAs(values, actingUserId(values.caller), 'updateOne');
  }

  /**
   * Set someone else's settings, for an admin choosing the configs they
   * search with (Trello 8rgMr2wW).
   */
  async updateOneForUser(
    values: UserSettingUpdateOneInput & { userId: string },
  ): Promise<UserSetting> {
    return this.updateAs(values, values.userId, 'updateOneForUser');
  }

  private async updateAs(
    values: UserSettingUpdateOneInput,
    userId: string,
    method: 'updateOne' | 'updateOneForUser',
  ): Promise<UserSetting> {
    const forSomeoneElse = method === 'updateOneForUser';
    // Reached before any config is checked, so someone out of reach is
    // "not found" whatever the body says
    const entity = await this.getOrCreateEntity(values.caller, method, userId);
    const context = {
      module: 'UserSettingService',
      method: 'updateOne',
      ...this.contextService.getLoggingContext(),
      userId,
    };

    this.logger.logWithContext(
      userSettingLogs.updateStarting.replace({ userId }),
      context,
    );

    // Validate ownership of every config being set to a non-null id. The FK
    // guarantees the id exists, but not that it belongs to this user - a
    // readOne against the owning config service (scoped by userId) is what
    // enforces that. A null clears the default and skips validation.
    await this.assertOwned(
      userId,
      'embedding',
      values.defaultSearchEmbeddingConfigId,
      (id) => this.embeddingConfigService.readOne(values.caller, id),
      EmbeddingConfigNotFoundError,
    );
    await this.assertOwned(
      userId,
      'rag',
      values.defaultRagConfigId,
      (id) => this.ragConfigService.readOne(values.caller, id),
      RagConfigNotFoundError,
    );
    await this.assertOwned(
      userId,
      'agent',
      values.defaultAgentConfigId,
      (id) => this.agentConfigService.readOne(values.caller, id),
      AgentConfigNotFoundError,
    );
    await this.assertOwned(
      userId,
      'rerank',
      values.defaultRerankConfigId,
      (id) => this.rerankConfigService.readOne(values.caller, id),
      RerankConfigNotFoundError,
    );
    await this.assertOwned(
      userId,
      'citation',
      values.defaultCitationConfigId,
      (id) => this.citationConfigService.readOne(values.caller, id),
      CitationConfigNotFoundError,
    );

    // Someone else's configs must also be in an organization they're in,
    // or they couldn't use them
    if (forSomeoneElse) {
      await this.assertInTheirOrganizations(
        userId,
        entity.organizationId,
        values,
      );
    }

    if (values.defaultSearchEmbeddingConfigId !== undefined) {
      entity.defaultSearchEmbeddingConfigId =
        values.defaultSearchEmbeddingConfigId;
    }
    if (values.defaultRagConfigId !== undefined) {
      entity.defaultRagConfigId = values.defaultRagConfigId;
    }
    if (values.defaultAgentConfigId !== undefined) {
      entity.defaultAgentConfigId = values.defaultAgentConfigId;
    }
    if (values.defaultRerankConfigId !== undefined) {
      entity.defaultRerankConfigId = values.defaultRerankConfigId;
    }
    if (values.defaultCitationConfigId !== undefined) {
      entity.defaultCitationConfigId = values.defaultCitationConfigId;
    }

    const saved = await this.userSettingRepository.save(entity);

    this.logger.logWithContext(
      userSettingLogs.updateComplete.replace({ userId }),
      context,
    );

    return this.toUserSetting(saved);
  }

  // A default has to be a config of the organization these settings are in,
  // which the person is a member of
  private async assertInTheirOrganizations(
    userId: string,
    organizationId: string,
    values: UserSettingUpdateOneInput,
  ): Promise<void> {
    const chosen: [string, string | null | undefined][] = [
      ['embedding', values.defaultSearchEmbeddingConfigId],
      ['rag', values.defaultRagConfigId],
      ['agent', values.defaultAgentConfigId],
      ['rerank', values.defaultRerankConfigId],
      ['citation', values.defaultCitationConfigId],
    ];
    for (const [kind, id] of chosen) {
      if (!id) {
        continue;
      }
      const [found] = await this.userSettingRepository.manager.query(
        `SELECT 1 FROM ${kind}_config config
         JOIN organization_user
           ON organization_user.organization_id = config.organization_id
         WHERE config.id = $1 AND organization_user.user_id = $2
           AND config.organization_id = $3`,
        [id, userId, organizationId],
      );
      if (!found) {
        throw new UserSettingConfigNotFoundError(kind, id);
      }
    }
  }

  // Runs the owning config service's ownership-checked readOne for a config
  // being set as a default, translating its typed NotFound into a single
  // UserSettingConfigNotFoundError the controller maps to a 404. A no-op
  // when the value is undefined (leave unchanged) or null (clear).
  private async assertOwned(
    userId: string,
    kind: string,
    id: string | null | undefined,
    read: (id: string) => Promise<unknown>,
    NotFoundCtor: new (...args: any[]) => Error,
  ): Promise<void> {
    if (!id) {
      return;
    }

    try {
      await read(id);
    } catch (error) {
      if (error instanceof NotFoundCtor) {
        this.logger.errorWithContext(
          userSettingLogs.configNotFound.replace({ kind, userId, id }),
          '',
          {
            module: 'UserSettingService',
            method: 'assertOwned',
            ...this.contextService.getLoggingContext(),
            userId,
          },
        );
        throw new UserSettingConfigNotFoundError(kind, id);
      }
      throw error;
    }
  }
}
