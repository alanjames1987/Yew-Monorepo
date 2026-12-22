import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, LessThan, Repository } from 'typeorm';

import {
  BaseReadManyInput,
  applyBaseReadManyFilters,
} from '../../common/service/input';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';
import { OrganizationUserService } from '../organization-user/organization-user.service';

import {
  UserIntegrationContentTaskEntity,
  UserIntegrationContentTaskStatus,
  USER_INTEGRATION_CONTENT_TASK_LIVE_STATUSES,
} from './entities/user-integration-content-task.entity';

import { UserIntegrationContentTaskNotFoundError } from './user-integration-content-task.error';

import { userIntegrationContentTaskLogs } from './user-integration-content-task.log';
import { Caller, callerLabel } from '../../common/permission/caller';
import { secure } from '../../common/permission/secure';
import { userIntegrationContentTaskRecipe } from './user-integration-content-task.permission';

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

export interface UserIntegrationContentTaskReadManyInput extends BaseReadManyInput {
  caller: Caller;
  inStatuses?: string[];
  inIntegrationDomains?: string[];
  ninIntegrationDomains?: string[];
  inUserIntegrationIds?: string[];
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
      userId: callerLabel(values.caller),
    };

    this.logger.logWithContext(
      userIntegrationContentTaskLogs.readManyStarting.replace({
        userId: callerLabel(values.caller),
      }),
      context,
    );

    const qb = this.taskRepository.createQueryBuilder('task');
    // Only tasks this caller's grants reach; user_id is the integration's
    // owner
    secure(qb, userIntegrationContentTaskRecipe, 'readMany', values.caller);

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
    if (values.inUserIntegrationIds?.length) {
      qb.andWhere('task.user_integration_id IN (:...inUserIntegrationIds)', {
        inUserIntegrationIds: values.inUserIntegrationIds,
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
    caller: Caller,
    id: string,
  ): Promise<UserIntegrationContentTask> {
    const entity = await secure(
      this.taskRepository
        .createQueryBuilder('task')
        .where('task.id = :id', { id }),
      userIntegrationContentTaskRecipe,
      'readOne',
      caller,
    ).getOne();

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

  /**
   * Producer-owned creation + de-duplication (Trello cbm9FjM0). Inserts a fresh
   * `queued` row and returns whether it was created:
   *   - true  -> this is a new live task; the caller should enqueue it.
   *   - false -> a live ('queued'/'active') task with the same bull_job_id
   *              already exists (the partial unique index UQ_task_live_bull_job_id
   *              rejected the insert) -> the caller should SKIP the enqueue.
   *
   * This moves de-dup out of the broker (Bull's jobId collision) and into
   * Postgres, so it survives a future move to RabbitMQ. The uniqueness is
   * enforced atomically by the DB, so two concurrent producers racing the same
   * task can't both win.
   */
  async createQueued(
    input: UserIntegrationContentTaskSyncInput,
  ): Promise<boolean> {
    return this.insertUnlessLive({
      ...this.baseColumns(input),
      status: 'queued',
      queuedAt: new Date(),
    });
  }

  // Inserts the row unless a live ('queued'/'active') row for the same
  // bull_job_id already exists, and says whether it did. ON CONFLICT DO
  // NOTHING lets the partial unique index UQ_task_live_bull_job_id answer
  // "already there" without a failed insert, which Postgres would log as an
  // ERROR - hundreds a night when the crawler re-finds pages it has queued.
  // The table has no other unique index besides its generated id.
  private async insertUnlessLive(
    values: Partial<UserIntegrationContentTaskEntity>,
  ): Promise<boolean> {
    const result = await this.taskRepository
      .createQueryBuilder()
      .insert()
      .values(values as UserIntegrationContentTaskEntity)
      .orIgnore()
      .execute();
    return Array.isArray(result.raw) && result.raw.length > 0;
  }

  // Correlates a lifecycle event to the latest non-terminal row for the same
  // bullJobId (Bull guarantees at most one in-flight job per content-derived id)
  // and advances it. Resilient to a missed earlier event: a terminal/active
  // event with no open row simply creates the row in that state. A fresh
  // `queued` event when an open row already exists is a dedup hit (the same task
  // re-enqueued while still pending) and is ignored, not duplicated.
  //
  // The producer inserts the 'queued' row itself (createQueued) and the
  // broker's 'waiting' event then arrives here too, so both can try to
  // create the same live row at once. Creating a live row therefore goes
  // through insertUnlessLive: losing that race means the row now exists, so
  // a 'queued' event is done and an 'active' event advances that row.
  private async applyEvent(
    status: UserIntegrationContentTaskStatus,
    input: UserIntegrationContentTaskSyncInput,
  ): Promise<void> {
    let open = await this.findLive(input.bullJobId);

    if (status === 'queued') {
      if (!open) {
        await this.insertUnlessLive({
          ...this.baseColumns(input),
          status: 'queued',
          queuedAt: new Date(),
        });
      }
      return;
    }

    const now = new Date();

    if (!open && USER_INTEGRATION_CONTENT_TASK_LIVE_STATUSES.includes(status)) {
      const fresh = this.taskRepository.create({
        ...this.baseColumns(input),
        status,
      });
      this.advance(fresh, status, input, now);
      if (await this.insertUnlessLive(fresh)) {
        return;
      }
      open = await this.findLive(input.bullJobId);
    }

    const entity =
      open ??
      this.taskRepository.create({
        ...this.baseColumns(input),
        status,
      });
    this.advance(entity, status, input, now);
    await this.taskRepository.save(entity);
  }

  private findLive(
    bullJobId: string,
  ): Promise<UserIntegrationContentTaskEntity | null> {
    return this.taskRepository.findOne({
      where: {
        bullJobId,
        status: In(USER_INTEGRATION_CONTENT_TASK_LIVE_STATUSES),
      },
      order: { createdAt: 'DESC' },
    });
  }

  // Moves a row to the event's status and copies what the event carries
  private advance(
    entity: UserIntegrationContentTaskEntity,
    status: UserIntegrationContentTaskStatus,
    input: UserIntegrationContentTaskSyncInput,
    now: Date,
  ): void {
    entity.status = status;
    entity.attemptsMade = input.attemptsMade ?? entity.attemptsMade ?? null;
    if (input.outputCount !== undefined) entity.outputCount = input.outputCount;
    if (input.followUpTaskCount !== undefined) {
      entity.followUpTaskCount = input.followUpTaskCount;
    }
    if (input.error !== undefined) entity.error = input.error;
    if (status === 'active' && !entity.startedAt) entity.startedAt = now;
    if (TERMINAL_STATUSES.includes(status)) entity.finishedAt = now;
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
  /**
   * Broker-comparison reconcile (Trello cbm9FjM0). Given the set of job ids the
   * broker still owns, mark any LIVE ('queued'/'active') ledger row whose
   * bull_job_id is NOT among them as `stalled` (terminal). This is what keeps
   * the ledger honest when a lifecycle event is lost (e.g. a container recreate
   * drops the 'completed' event), and - critically now that the producer de-dups
   * on a partial unique index - it stops a phantom live row from becoming a
   * poison pill that permanently blocks re-enqueuing a real task.
   *
   * A graceMs window protects a just-reserved row from being swept before its
   * broker job is visible. An empty liveBullJobIds means the broker holds
   * nothing, so every live-but-old row is an orphan.
   */
  async reconcileOrphanedLiveTasks(
    liveBullJobIds: string[],
    graceMs: number,
  ): Promise<number> {
    const cutoff = new Date(Date.now() - graceMs);
    const qb = this.taskRepository
      .createQueryBuilder()
      .update()
      .set({
        status: 'stalled',
        finishedAt: () => 'now()',
        updatedAt: () => 'now()',
      })
      .where('status IN (:...live)', {
        live: USER_INTEGRATION_CONTENT_TASK_LIVE_STATUSES,
      })
      .andWhere('updated_at < :cutoff', { cutoff });

    if (liveBullJobIds.length > 0) {
      qb.andWhere('(bull_job_id IS NULL OR bull_job_id NOT IN (:...liveIds))', {
        liveIds: liveBullJobIds,
      });
    }

    const result = await qb.execute();
    const count = result.affected ?? 0;
    if (count > 0) {
      this.logger.logWithContext(
        userIntegrationContentTaskLogs.reconcileStalledComplete.replace({
          count,
        }),
        {
          module: 'UserIntegrationContentTaskService',
          method: 'reconcileOrphanedLiveTasks',
          ...this.contextService.getLoggingContext(),
        },
      );
    }
    return count;
  }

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
