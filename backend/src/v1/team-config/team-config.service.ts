import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';

import {
  CustomLoggerService,
  LogContext,
} from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';
import { Caller } from '../../common/permission/caller';
import {
  reachableOrganizationIds,
  secure,
} from '../../common/permission/secure';
import {
  CONFIG_KINDS,
  ConfigKind,
} from '../../common/permission/team-defaults';

import { TeamConfigEntity } from './entities/team-config.entity';
import { teamConfigRecipe } from './team-config.permission';
import {
  TeamConfigInvalidConfigError,
  TeamConfigTeamNotFoundError,
} from './team-config.error';
import { teamConfigLogs } from './team-config.log';

// Domain types

export interface TeamConfig {
  teamId: string;
  embeddingConfigId: string | null;
  ragConfigId: string | null;
  agentConfigId: string | null;
  rerankConfigId: string | null;
  citationConfigId: string | null;
}

export interface TeamConfigUpdateOneInput {
  caller: Caller;
  teamId: string;
  // null clears it; left out keeps it
  embeddingConfigId?: string | null;
  ragConfigId?: string | null;
  agentConfigId?: string | null;
  rerankConfigId?: string | null;
  citationConfigId?: string | null;
}

const FIELD: Record<ConfigKind, keyof TeamConfig> = {
  embedding: 'embeddingConfigId',
  rag: 'ragConfigId',
  agent: 'agentConfigId',
  rerank: 'rerankConfigId',
  citation: 'citationConfigId',
};

// Service

@Injectable()
export class TeamConfigService {
  constructor(
    @InjectRepository(TeamConfigEntity)
    private readonly teamConfigRepository: Repository<TeamConfigEntity>,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

  private logContext(method: string): LogContext {
    return {
      module: 'TeamConfigService',
      method,
      ...this.contextService.getLoggingContext(),
    };
  }

  // The team's organization, if the caller holds the permission there;
  // otherwise the team is "not found"
  private async organizationOf(
    caller: Caller,
    teamId: string,
    permission: string,
    manager: EntityManager = this.teamConfigRepository.manager,
  ): Promise<string> {
    const [team]: { organization_id: string }[] = await manager.query(
      'SELECT organization_id FROM team WHERE id = $1',
      [teamId],
    );
    if (!team) {
      throw new TeamConfigTeamNotFoundError(teamId);
    }
    if (caller.kind === 'user') {
      const reachable = await reachableOrganizationIds(
        manager,
        caller,
        permission,
      );
      if (!reachable.includes(team.organization_id)) {
        throw new TeamConfigTeamNotFoundError(teamId);
      }
    }
    return team.organization_id;
  }

  private toTeamConfig(
    teamId: string,
    entity: TeamConfigEntity | null,
  ): TeamConfig {
    return {
      teamId,
      embeddingConfigId: entity?.embeddingConfigId ?? null,
      ragConfigId: entity?.ragConfigId ?? null,
      agentConfigId: entity?.agentConfigId ?? null,
      rerankConfigId: entity?.rerankConfigId ?? null,
      citationConfigId: entity?.citationConfigId ?? null,
    };
  }

  /** A team's default configs; all null until an admin sets them. */
  async readOne(caller: Caller, teamId: string): Promise<TeamConfig> {
    await this.organizationOf(caller, teamId, 'teamConfig.readOne');
    const entity = await secure(
      this.teamConfigRepository
        .createQueryBuilder('team_config')
        .where('team_config.teamId = :teamId', { teamId }),
      teamConfigRecipe,
      'readOne',
      caller,
    ).getOne();
    return this.toTeamConfig(teamId, entity);
  }

  /**
   * Set a team's default configs. Each must be in the team's organization.
   */
  async updateOne(values: TeamConfigUpdateOneInput): Promise<TeamConfig> {
    await this.teamConfigRepository.manager.transaction(async (manager) => {
      const organizationId = await this.organizationOf(
        values.caller,
        values.teamId,
        'teamConfig.updateOne',
        manager,
      );

      for (const kind of CONFIG_KINDS) {
        const id = values[FIELD[kind] as keyof TeamConfigUpdateOneInput] as
          string | null | undefined;
        if (!id) {
          continue;
        }
        const [found] = await manager.query(
          `SELECT 1 FROM ${kind}_config WHERE id = $1 AND organization_id = $2`,
          [id, organizationId],
        );
        if (!found) {
          throw new TeamConfigInvalidConfigError(kind, id);
        }
      }

      const repository = manager.getRepository(TeamConfigEntity);
      const existing = await secure(
        repository
          .createQueryBuilder('team_config')
          .where('team_config.teamId = :teamId', { teamId: values.teamId }),
        teamConfigRecipe,
        'updateOne',
        values.caller,
      ).getOne();
      const entity =
        existing ??
        repository.create({ teamId: values.teamId, organizationId });
      for (const kind of CONFIG_KINDS) {
        const field = FIELD[kind] as keyof TeamConfigUpdateOneInput &
          keyof TeamConfigEntity;
        const value = values[field] as string | null | undefined;
        if (value !== undefined) {
          (entity as unknown as Record<string, string | null>)[field] = value;
        }
      }
      await repository.save(entity);
    });

    this.logger.logWithContext(
      teamConfigLogs.updateOneComplete.replace({ teamId: values.teamId }),
      this.logContext('updateOne'),
    );

    return this.readOne(values.caller, values.teamId);
  }
}
