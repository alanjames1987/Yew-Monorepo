import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import {
  BaseReadManyInput,
  applyBaseReadManyFilters,
} from '../../common/service/input';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import { RagConfigEntity } from '../rag-config/entities/rag-config.entity';

import { RagConfigHistoryEntity } from './entities/rag-config-history.entity';

import { ragConfigHistoryLogs } from './rag-config-history.log';

import { OrganizationUserService } from '../organization-user/organization-user.service';

// Domain types

export interface RagConfigHistory {
  id: string;
  ragConfigId: string;
  organizationId: string;
  createdByUserId: string;
  snapshot: Record<string, any>;
  createdAt: Date;
}

export interface RagConfigHistoryReadManyInput extends BaseReadManyInput {
  userId: string;
  // Standard in*/nin* array filters on the parent rag_config - include only /
  // exclude snapshots belonging to these configs. Omitted = no constraint.
  inRagConfigIds?: string[];
  ninRagConfigIds?: string[];
}

// Service
//
// Append-only audit trail of rag_config. Written by RagConfigService after
// every create/update (see recordSnapshot), read back organization-scoped by the
// history API. There is deliberately no update/delete - rows only leave when
// the parent rag_config is deleted (ON DELETE CASCADE).

@Injectable()
export class RagConfigHistoryService {
  constructor(
    @InjectRepository(RagConfigHistoryEntity)
    private readonly ragConfigHistoryRepository: Repository<RagConfigHistoryEntity>,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
    private readonly organizationUserService: OrganizationUserService,
  ) {}

  private toRagConfigHistory(entity: RagConfigHistoryEntity): RagConfigHistory {
    return {
      id: entity.id,
      ragConfigId: entity.ragConfigId,
      organizationId: entity.organizationId,
      createdByUserId: entity.createdByUserId,
      snapshot: entity.snapshot,
      createdAt: entity.createdAt,
    };
  }

  // Build the jsonb snapshot from a rag_config row. The secret apiKey is
  // deliberately excluded - it's never returned over the API, matching
  // RagConfigService.toRagConfig()'s redaction posture.
  private buildSnapshot(ragConfig: RagConfigEntity): Record<string, any> {
    return {
      id: ragConfig.id,
      organizationId: ragConfig.organizationId,
      createdByUserId: ragConfig.createdByUserId,
      provider: ragConfig.provider,
      name: ragConfig.name,
      model: ragConfig.model,
      baseUrl: ragConfig.baseUrl,
      prompt: ragConfig.prompt,
      createdAt: ragConfig.createdAt,
      updatedAt: ragConfig.updatedAt,
    };
  }

  /**
   * Write hook: snapshot a rag_config's current full state as one history
   * row. Called by RagConfigService after a successful create/update, so
   * every write path is covered. The organization is carried off the
   * rag_config itself (cascade-FK rule); userId is whoever made the change.
   *
   * Defensive by design: a history-write failure is logged and swallowed so
   * it can never break the main create/update it's recording.
   */
  async recordSnapshot(
    ragConfig: RagConfigEntity,
    userId: string,
  ): Promise<void> {
    const context = {
      module: 'RagConfigHistoryService',
      method: 'recordSnapshot',
      ...this.contextService.getLoggingContext(),
      userId,
      ragConfigId: ragConfig.id,
    };

    try {
      const entity = this.ragConfigHistoryRepository.create({
        ragConfigId: ragConfig.id,
        organizationId: ragConfig.organizationId,
        createdByUserId: userId,
        snapshot: this.buildSnapshot(ragConfig),
      });

      const saved = await this.ragConfigHistoryRepository.save(entity);

      this.logger.logWithContext(
        ragConfigHistoryLogs.recordSnapshotComplete.replace({
          id: saved.id,
          ragConfigId: ragConfig.id,
          userId,
        }),
        context,
      );
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.errorWithContext(
        ragConfigHistoryLogs.recordSnapshotFailed.replace({
          ragConfigId: ragConfig.id,
          error: reason,
        }),
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );
    }
  }

  /**
   * List a user's rag_config snapshots, newest first. Read-only history
   * scoped to the caller's own configs, with the standard pagination and
   * in / nin array filters (inRagConfigIds / ninRagConfigIds).
   */
  async readMany(
    values: RagConfigHistoryReadManyInput,
  ): Promise<{ total: number; results: RagConfigHistory[] }> {
    const context = {
      module: 'RagConfigHistoryService',
      method: 'readMany',
      ...this.contextService.getLoggingContext(),
      userId: values.userId,
    };

    this.logger.logWithContext(
      ragConfigHistoryLogs.readManyStarting.replace({ userId: values.userId }),
      context,
    );

    const qb =
      this.ragConfigHistoryRepository.createQueryBuilder('rag_config_history');
    const organizationId =
      await this.organizationUserService.readOrganizationIdForUser(
        values.userId,
      );
    qb.where('rag_config_history.organization_id = :organizationId', {
      organizationId,
    });

    if (values.inRagConfigIds?.length) {
      qb.andWhere('rag_config_history.rag_config_id IN (:...inRagConfigIds)', {
        inRagConfigIds: values.inRagConfigIds,
      });
    }

    if (values.ninRagConfigIds?.length) {
      qb.andWhere(
        'rag_config_history.rag_config_id NOT IN (:...ninRagConfigIds)',
        { ninRagConfigIds: values.ninRagConfigIds },
      );
    }

    applyBaseReadManyFilters(qb, values);
    qb.orderBy('rag_config_history.created_at', 'DESC');
    qb.skip(values.skip ?? 0);
    qb.take(values.limit ?? 10);

    const [entities, total] = await qb.getManyAndCount();

    this.logger.logWithContext(
      ragConfigHistoryLogs.readManyComplete.replace({ total }),
      context,
    );

    return {
      total,
      results: entities.map((entity) => this.toRagConfigHistory(entity)),
    };
  }
}
