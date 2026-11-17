import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, LessThan, Repository } from 'typeorm';

import {
  BaseReadManyInput,
  applyBaseReadManyFilters,
} from '../../common/service/input';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import {
  UserIntegrationContentTaskEntity,
  UserIntegrationContentTaskStatus,
  USER_INTEGRATION_CONTENT_TASK_LIVE_STATUSES,
} from './entities/user-integration-content-task.entity';

import { UserIntegrationContentTaskNotFoundError } from './user-integration-content-task.error';

import { userIntegrationContentTaskLogs } from './user-integration-content-task.log';

// Domain type

export interface UserIntegrationContentTask {
  id: string;
  userId: string;
  userIntegrationId: string | null;
  integrationDomain: string;
  taskType: string;
  status: UserIntegrationContentTaskStatus;
  payload: Record<string, any>;
  outputCount: number | null;
  followUpTaskCount: number | null;
  attemptsMade: number | null;
  error: string | null;
  queuedAt: Date | null;
  startedAt: Date | null;
  finishedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface UserIntegrationContentTaskReadManyInput
  extends BaseReadManyInput {
  userId: string;
  inStatuses?: string[];
  inIntegrationDomains?: string[];
  ninIntegrationDomains?: string[];
}

// Normalized, pre-redacted input the mirror hands in for each lifecycle event.
// Deliberately decoupled from Bull's Job type (TaskMirrorService does the
// extraction/redaction) so this service never imports bull.
export interface UserIntegrationContentTaskSyncInput {
  bullJobId: string;
  userId: string;
  userIntegrationId?: string | null;
  integrationDomain: string;
  taskType: string;
  attemptsMade?: number;
  payload: Record<string, any>;
  outputCount?: number;
  followUpTaskCount?: number;
  error?: string;
}

const TERMINAL_STATUSES: UserIntegrationContentTaskStatus[] = [
  'completed',
  'failed',
  'stalled',
];

@Injectable()
export class UserIntegrationContentTaskService {
  constructor(
    @InjectRepository(UserIntegrationContentTaskEntity)
    private readonly taskRepository: Repository<UserIntegrationContentTaskEntity>,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

  private toTask(
    entity: UserIntegrationContentTaskEntity,
  ): UserIntegrationContentTask {
    return {
      id: entity.id,
      userId: entity.userId,
      userIntegrationId: entity.userIntegrationId,
      integrationDomain: entity.integrationDomain,
      taskType: entity.taskType,
      status: entity.status,
      payload: entity.payload || {},
      outputCount: entity.outputCount,
      followUpTaskCount: entity.followUpTaskCount,
      attemptsMade: entity.attemptsMade,
      error: entity.error,
      queuedAt: entity.queuedAt,
      startedAt: entity.startedAt,
      finishedAt: entity.finishedAt,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }

  // -- Read side (the API) -------------------------------------------------

  async readMany(
    values: UserIntegrationContentTaskReadManyInput,
  ): Promise<{ total: number; results: UserIntegrationContentTask[] }> {
    const context = {
      module: 'UserIntegrationContentTaskService',
      method: 'readMany',
      ...this.contextService.getLoggingContext(),
      userId: values.userId,
    };

    this.logger.logWithContext(
      userIntegrationContentTaskLogs.readManyStarting.replace({
        userId: values.userId,
      }),
      context,
    );

    const qb = this.taskRepository.createQueryBuilder('task');
    qb.where('task.user_id = :userId', { userId: values.userId });

    if (values.inStatuses?.length) {
      qb.andWhere('task.status IN (:...inStatuses)', {
        inStatuses: values.inStatuses,
      });
    }
    if (values.inIntegrationDomains?.length) {
      qb.andWhere('task.integration_domain IN (:...inIntegrationDomains)', {
        inIntegrationDomains: values.inIntegrationDomains,
      });
    }
    if (values.ninIntegrationDomains?.length) {
      qb.andWhere(
        'task.integration_domain NOT IN (:...ninIntegrationDomains)',
        { ninIntegrationDomains: values.ninIntegrationDomains },
      );
    }

    applyBaseReadManyFilters(qb, values);
    qb.orderBy('task.created_at', 'DESC');
    qb.skip(values.skip ?? 0);
    qb.take(values.limit ?? 10);

    const [entities, total] = await qb.getManyAndCount();

    this.logger.logWithContext(
      userIntegrationContentTaskLogs.readManyComplete.replace({ total }),
      context,
    );

    return { total, results: entities.map((e) => this.toTask(e)) };
  }

  async readOne(
    userId: string,
    id: string,
  ): Promise<UserIntegrationContentTask> {
    const entity = await this.taskRepository.findOne({ where: { id, userId } });

    if (!entity) {
      this.logger.errorWithContext(
        userIntegrationContentTaskLogs.readOneNotFoundError.replace({ id }),
        '',
        {
          module: 'UserIntegrationContentTaskService',
          method: 'readOne',
          ...this.contextService.getLoggingContext(),
        },
      );
      throw new UserIntegrationContentTaskNotFoundError(id);
    }

    return this.toTask(entity);
  }

  // -- Mirror side (written by TaskMirrorService off Bull events) ----------

  async recordQueued(
    input: UserIntegrationContentTaskSyncInput,
  ): Promise<void> {
    await this.applyEvent('queued', input);
  }

  async markActive(input: UserIntegrationContentTaskSyncInput): Promise<void> {
    await this.applyEvent('active', input);
  }

  async markCompleted(
    input: UserIntegrationContentTaskSyncInput,
  ): Promise<void> {
    await this.applyEvent('completed', input);
  }

  async markFailed(input: UserIntegrationContentTaskSyncInput): Promise<void> {
    await this.applyEvent('failed', input);
  }

  async markStalled(input: UserIntegrationContentTaskSyncInput): Promise<void> {
    await this.applyEvent('stalled', input);
  }

  // Correlates a lifecycle event to the latest non-terminal row for the same
  // bullJobId (Bull guarantees at most one in-flight job per content-derived id)
  // and advances it. Resilient to a missed earlier event: a terminal/active
  // event with no open row simply creates the row in that state. A fresh
  // `queued` event when an open row already exists is a dedup hit (the same task
  // re-enqueued while still pending) and is ignored, not duplicated.
  private async applyEvent(
    status: UserIntegrationContentTaskStatus,
    input: UserIntegrationContentTaskSyncInput,
  ): Promise<void> {
    const open = await this.taskRepository.findOne({
      where: {
        bullJobId: input.bullJobId,
        status: In(USER_INTEGRATION_CONTENT_TASK_LIVE_STATUSES),
      },
      order: { createdAt: 'DESC' },
    });

    if (status === 'queued') {
      if (open) {
        return;
      }
      await this.taskRepository.save(
        this.taskRepository.create({
          ...this.baseColumns(input),
          status: 'queued',
          queuedAt: new Date(),
        }),
      );
      return;
    }

    const now = new Date();
    const terminal = TERMINAL_STATUSES.includes(status);

    const entity =
      open ??
      this.taskRepository.create({
        ...this.baseColumns(input),
        status,
      });

    entity.status = status;
    entity.attemptsMade = input.attemptsMade ?? entity.attemptsMade ?? null;
    if (input.outputCount !== undefined) entity.outputCount = input.outputCount;
    if (input.followUpTaskCount !== undefined) {
      entity.followUpTaskCount = input.followUpTaskCount;
    }
    if (input.error !== undefined) entity.error = input.error;
    if (status === 'active' && !entity.startedAt) entity.startedAt = now;
    if (terminal) entity.finishedAt = now;

    await this.taskRepository.save(entity);
  }

  private baseColumns(
    input: UserIntegrationContentTaskSyncInput,
  ): Partial<UserIntegrationContentTaskEntity> {
    return {
      userId: input.userId,
      userIntegrationId: input.userIntegrationId ?? null,
      integrationDomain: input.integrationDomain,
      taskType: input.taskType,
      bullJobId: input.bullJobId,
      payload: input.payload ?? {},
      attemptsMade: input.attemptsMade ?? null,
    };
  }

  // Marks long-orphaned `active` rows as `stalled`. Targets only `active` (a
  // worker that started but never emitted a terminal event, e.g. an OOM/crash) -
  // NOT `queued`, which can legitimately sit for a long time behind a deep
  // backlog. Since Bull purges finished jobs, these rows can't be re-derived, so
  // this is the only way they ever leave the live view.
  async reconcileStalled(olderThanMs: number): Promise<number> {
    const cutoff = new Date(Date.now() - olderThanMs);
    const result = await this.taskRepository.update(
      { status: 'active', startedAt: LessThan(cutoff) },
      { status: 'stalled', finishedAt: new Date() },
    );
    const count = result.affected ?? 0;
    if (count > 0) {
      this.logger.logWithContext(
        userIntegrationContentTaskLogs.reconcileStalledComplete.replace({
          count,
        }),
        {
          module: 'UserIntegrationContentTaskService',
          method: 'reconcileStalled',
          ...this.contextService.getLoggingContext(),
        },
      );
    }
    return count;
  }
}
