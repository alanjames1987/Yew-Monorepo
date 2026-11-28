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
import { UserSettingConfigNotFoundError } from './user-setting.error';
import { userSettingLogs } from './user-setting.log';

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
  userId: string;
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
  private async getOrCreateEntity(userId: string): Promise<UserSettingEntity> {
    const existing = await this.userSettingRepository.findOne({
      where: { userId },
    });
    if (existing) {
      return existing;
    }

    const created = this.userSettingRepository.create({
      userId,
      defaultSearchEmbeddingConfigId: null,
      defaultRagConfigId: null,
      defaultAgentConfigId: null,
      defaultRerankConfigId: null,
      defaultCitationConfigId: null,
    });

    // The unique constraint on user_id makes this race-safe: if two
    // concurrent requests both insert, one wins and the other hits a unique
    // violation - re-read and use the winner's row.
    try {
      return await this.userSettingRepository.save(created);
    } catch (error) {
      const fallback = await this.userSettingRepository.findOne({
        where: { userId },
      });
      if (fallback) {
        return fallback;
      }
      throw error;
    }
  }

  async read(userId: string): Promise<UserSetting> {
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

    const entity = await this.getOrCreateEntity(userId);

    this.logger.logWithContext(
      userSettingLogs.readComplete.replace({ userId }),
      context,
    );

    return this.toUserSetting(entity);
  }

  async updateOne(values: UserSettingUpdateOneInput): Promise<UserSetting> {
    const context = {
      module: 'UserSettingService',
      method: 'updateOne',
      ...this.contextService.getLoggingContext(),
      userId: values.userId,
    };

    this.logger.logWithContext(
      userSettingLogs.updateStarting.replace({ userId: values.userId }),
      context,
    );

    // Validate ownership of every config being set to a non-null id. The FK
    // guarantees the id exists, but not that it belongs to this user - a
    // readOne against the owning config service (scoped by userId) is what
    // enforces that. A null clears the default and skips validation.
    await this.assertOwned(
      values.userId,
      'embedding',
      values.defaultSearchEmbeddingConfigId,
      (id) => this.embeddingConfigService.readOne(values.userId, id),
      EmbeddingConfigNotFoundError,
    );
    await this.assertOwned(
      values.userId,
      'rag',
      values.defaultRagConfigId,
      (id) => this.ragConfigService.readOne(values.userId, id),
      RagConfigNotFoundError,
    );
    await this.assertOwned(
      values.userId,
      'agent',
      values.defaultAgentConfigId,
      (id) => this.agentConfigService.readOne(values.userId, id),
      AgentConfigNotFoundError,
    );
    await this.assertOwned(
      values.userId,
      'rerank',
      values.defaultRerankConfigId,
      (id) => this.rerankConfigService.readOne(values.userId, id),
      RerankConfigNotFoundError,
    );
    await this.assertOwned(
      values.userId,
      'citation',
      values.defaultCitationConfigId,
      (id) => this.citationConfigService.readOne(values.userId, id),
      CitationConfigNotFoundError,
    );

    const entity = await this.getOrCreateEntity(values.userId);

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
      userSettingLogs.updateComplete.replace({ userId: values.userId }),
      context,
    );

    return this.toUserSetting(saved);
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
