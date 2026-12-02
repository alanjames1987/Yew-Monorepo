import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import {
  BaseReadManyInput,
  applyBaseReadManyFilters,
} from '../../common/service/input';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import { AgentConfigHistoryEntity } from './entities/agent-config-history.entity';

import { AgentConfig } from './agent-config.service';

import { agentConfigHistoryLogs } from './agent-config-history.log';

import { OrganizationUserService } from '../organization-user/organization-user.service';

// Inputs

export interface AgentConfigHistoryReadManyInput extends BaseReadManyInput {
  userId: string;
  // Standard in* array filter - only include snapshots for these parent
  // agent_configs. Omitted = no constraint on agent_config_id.
  inAgentConfigIds?: string[];
}

// Service
//
// Owns the agent_config_history table: the write hook that snapshots a config
// (called by AgentConfigService on every create/update) and the read-only
// history API. Kept separate from AgentConfigService so the history logic
// lives in one place, and depends only on its own repository - no circular
// dependency on the config service.
@Injectable()
export class AgentConfigHistoryService {
  constructor(
    @InjectRepository(AgentConfigHistoryEntity)
    private readonly agentConfigHistoryRepository: Repository<AgentConfigHistoryEntity>,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
    private readonly organizationUserService: OrganizationUserService,
  ) {}

  /**
   * Append a history row snapshotting an agent_config's current public state.
   * Called from AgentConfigService after every successful create/update. The
   * caller passes the already-redacted public AgentConfig (no apiKey), and
   * organization_id is taken off that config per the cascade-FK rule;
   * userId is whoever made the change. A failure here
   * must never break the parent create/update, so everything is caught and
   * logged rather than thrown.
   */
  async recordSnapshot(config: AgentConfig, userId: string): Promise<void> {
    const context = {
      module: 'AgentConfigHistoryService',
      method: 'recordSnapshot',
      ...this.contextService.getLoggingContext(),
      userId,
    };

    try {
      // Defensive copy, and never persist the secret even if a credentialed
      // config object is ever passed in.
      const { apiKey: _apiKey, ...snapshot } = config as AgentConfig & {
        apiKey?: string | null;
      };

      const entity = this.agentConfigHistoryRepository.create({
        agentConfigId: config.id,
        organizationId: config.organizationId,
        createdByUserId: userId,
        snapshot,
      });

      const saved = await this.agentConfigHistoryRepository.save(entity);

      this.logger.logWithContext(
        agentConfigHistoryLogs.recordSnapshotComplete.replace({
          id: saved.id,
          agentConfigId: config.id,
          userId,
        }),
        context,
      );
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.errorWithContext(
        agentConfigHistoryLogs.recordSnapshotFailed.replace({
          agentConfigId: config.id,
          error: reason,
        }),
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );
    }
  }

  /**
   * List a user's agent_config history snapshots, newest first. Read-only,
   * scoped to the caller's own rows, with pagination and an optional
   * inAgentConfigIds filter.
   */
  async readMany(
    values: AgentConfigHistoryReadManyInput,
  ): Promise<{ total: number; results: AgentConfigHistoryEntity[] }> {
    const context = {
      module: 'AgentConfigHistoryService',
      method: 'readMany',
      ...this.contextService.getLoggingContext(),
      userId: values.userId,
    };

    this.logger.logWithContext(
      agentConfigHistoryLogs.readManyStarting.replace({
        userId: values.userId,
      }),
      context,
    );

    const qb = this.agentConfigHistoryRepository.createQueryBuilder(
      'agent_config_history',
    );
    const organizationId =
      await this.organizationUserService.readOrganizationIdForUser(
        values.userId,
      );
    qb.where('agent_config_history.organization_id = :organizationId', {
      organizationId,
    });

    if (values.inAgentConfigIds && values.inAgentConfigIds.length > 0) {
      qb.andWhere(
        'agent_config_history.agent_config_id IN (:...inAgentConfigIds)',
        { inAgentConfigIds: values.inAgentConfigIds },
      );
    }

    applyBaseReadManyFilters(qb, values);
    qb.orderBy('agent_config_history.created_at', 'DESC');
    qb.skip(values.skip ?? 0);
    qb.take(values.limit ?? 10);

    const [results, total] = await qb.getManyAndCount();

    this.logger.logWithContext(
      agentConfigHistoryLogs.readManyComplete.replace({ total }),
      context,
    );

    return { total, results };
  }
}
