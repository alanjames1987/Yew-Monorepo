import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import {
  BaseReadManyInput,
  applyBaseReadManyFilters,
} from '../../common/service/input';

import {
  CustomLoggerService,
  LogContext,
} from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import {
  TutorialStatusEntity,
  TutorialProgressStatus,
} from './entities/tutorial-status.entity';

import {
  TutorialStatusAlreadyExistsError,
  TutorialStatusNotFoundByTutorialNameError,
  TutorialStatusNotFoundError,
} from './tutorial-status.error';

import { tutorialStatusLogs } from './tutorial-status.log';
import {
  Caller,
  actingUserId,
  callerLabel,
  organizationFor,
} from '../../common/permission/caller';
import { assertWrite, secure } from '../../common/permission/secure';
import { tutorialStatusRecipe } from './tutorial-status.permission';

// Domain types

export interface TutorialStatus {
  id: string;
  userId: string;
  tutorialName: string;
  lastStep: string | null;
  status: TutorialProgressStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface TutorialStatusCreateOneInput {
  caller: Caller;
  tutorialName: string;
  lastStep?: string;
  status?: TutorialProgressStatus;
}

export interface TutorialStatusUpdateOneInput {
  caller: Caller;
  tutorialName: string;
  lastStep?: string | null;
  status?: TutorialProgressStatus;
}

export interface TutorialStatusReadManyInput extends BaseReadManyInput {
  caller: Caller;
  inStatus?: TutorialProgressStatus[];
  ninStatus?: TutorialProgressStatus[];
  inTutorialName?: string[];
}

// Service
//
// One row per (userId, tutorialName) - see the unique index on
// TutorialStatusEntity. createOne() is the only write that can hit that
// constraint; updateOne() is keyed by tutorialName, not id, since the
// frontend only ever knows tutorial names.

@Injectable()
export class TutorialStatusService {
  constructor(
    @InjectRepository(TutorialStatusEntity)
    private readonly tutorialStatusRepository: Repository<TutorialStatusEntity>,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
  ) {}

  private toTutorialStatus(entity: TutorialStatusEntity): TutorialStatus {
    return {
      id: entity.id,
      userId: entity.userId,
      tutorialName: entity.tutorialName,
      lastStep: entity.lastStep,
      status: entity.status,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }

  async createOne(
    values: TutorialStatusCreateOneInput,
  ): Promise<TutorialStatus> {
    // Only for yourself: the row's owner is the caller
    const userId = actingUserId(values.caller);
    await assertWrite(
      this.tutorialStatusRepository.manager,
      tutorialStatusRecipe,
      'createOne',
      values.caller,
      { userId },
    );

    const context: LogContext = {
      module: 'TutorialStatusService',
      method: 'createOne',
      ...this.contextService.getLoggingContext(),
      userId: userId,
    };

    this.logger.logWithContext(
      tutorialStatusLogs.createOneStarting.replace({
        userId: userId,
        tutorialName: values.tutorialName,
      }),
      context,
    );

    // Progress is per organization (Trello ejNdM3Ei): the first-run
    // tutorial sets up that organization's configs
    const entity = this.tutorialStatusRepository.create({
      userId: userId,
      organizationId: organizationFor(values.caller),
      tutorialName: values.tutorialName,
      lastStep: values.lastStep ?? null,
      status: values.status ?? TutorialProgressStatus.IN_PROGRESS,
    });

    try {
      const saved = await this.tutorialStatusRepository.save(entity);

      this.logger.logWithContext(
        tutorialStatusLogs.createOneComplete.replace({
          id: saved.id,
          userId: userId,
          tutorialName: values.tutorialName,
        }),
        context,
      );

      return this.toTutorialStatus(saved);
    } catch (error: any) {
      // Postgres unique_violation on (userId, tutorialName) - same precise
      // check used elsewhere in this codebase (see
      // UserIntegrationEmbeddingConfigService.createOne), rather than
      // treating any save error as "already exists".
      const pgCode = error?.code || error?.driverError?.code;
      if (pgCode === '23505') {
        this.logger.errorWithContext(
          tutorialStatusLogs.createOneAlreadyExistsError.replace({
            userId: userId,
            tutorialName: values.tutorialName,
          }),
          '',
          context,
        );
        throw new TutorialStatusAlreadyExistsError(values.tutorialName);
      }
      throw error;
    }
  }

  async readMany(
    values: TutorialStatusReadManyInput,
  ): Promise<{ total: number; results: TutorialStatus[] }> {
    const context = {
      module: 'TutorialStatusService',
      method: 'readMany',
      ...this.contextService.getLoggingContext(),
      userId: callerLabel(values.caller),
    };

    this.logger.logWithContext(
      tutorialStatusLogs.readManyStarting.replace({
        userId: callerLabel(values.caller),
      }),
      context,
    );

    const qb =
      this.tutorialStatusRepository.createQueryBuilder('tutorial_status');
    // `own`: only the caller's rows
    secure(qb, tutorialStatusRecipe, 'readMany', values.caller);
    applyBaseReadManyFilters(qb, values);

    if (values.inStatus?.length) {
      qb.andWhere('tutorial_status.status IN (:...inStatus)', {
        inStatus: values.inStatus,
      });
    }

    if (values.ninStatus?.length) {
      qb.andWhere('tutorial_status.status NOT IN (:...ninStatus)', {
        ninStatus: values.ninStatus,
      });
    }

    if (values.inTutorialName?.length) {
      qb.andWhere('tutorial_status.tutorial_name IN (:...inTutorialName)', {
        inTutorialName: values.inTutorialName,
      });
    }

    qb.orderBy('tutorial_status.created_at', 'DESC');
    qb.skip(values.skip ?? 0);
    qb.take(values.limit ?? 10);

    const [entities, total] = await qb.getManyAndCount();

    this.logger.logWithContext(
      tutorialStatusLogs.readManyComplete.replace({ total }),
      context,
    );

    return {
      total,
      results: entities.map((entity) => this.toTutorialStatus(entity)),
    };
  }

  async readOne(caller: Caller, id: string): Promise<TutorialStatus> {
    const entity = await this.findOwned(caller, id);
    return this.toTutorialStatus(entity);
  }

  // All of the caller's rows, unpaginated - what the frontend calls at
  // login to decide which tutorials to auto-start.
  async readMe(caller: Caller): Promise<TutorialStatus[]> {
    // `own`: only the caller's rows
    const entities = await secure(
      this.tutorialStatusRepository.createQueryBuilder('tutorial_status'),
      tutorialStatusRecipe,
      'readMe',
      caller,
    ).getMany();
    const userId = callerLabel(caller);

    this.logger.logWithContext(
      tutorialStatusLogs.readMeComplete.replace({
        userId,
        total: entities.length,
      }),
      {
        module: 'TutorialStatusService',
        method: 'readMe',
        ...this.contextService.getLoggingContext(),
        userId,
      },
    );

    return entities.map((entity) => this.toTutorialStatus(entity));
  }

  async updateOne(
    values: TutorialStatusUpdateOneInput,
  ): Promise<TutorialStatus> {
    const userId = callerLabel(values.caller);
    const context = {
      module: 'TutorialStatusService',
      method: 'updateOne',
      ...this.contextService.getLoggingContext(),
      userId: userId,
    };

    // `own`: only the caller's row is found
    const entity = await secure(
      this.tutorialStatusRepository
        .createQueryBuilder('tutorial_status')
        .where('tutorial_status.tutorial_name = :tutorialName', {
          tutorialName: values.tutorialName,
        }),
      tutorialStatusRecipe,
      'updateOne',
      values.caller,
    ).getOne();

    if (!entity) {
      this.logger.errorWithContext(
        tutorialStatusLogs.updateOneNotFoundError.replace({
          userId: userId,
          tutorialName: values.tutorialName,
        }),
        '',
        context,
      );
      throw new TutorialStatusNotFoundByTutorialNameError(
        userId,
        values.tutorialName,
      );
    }

    if (values.lastStep !== undefined) {
      entity.lastStep = values.lastStep;
    }

    if (values.status !== undefined) {
      entity.status = values.status;
    }

    const saved = await this.tutorialStatusRepository.save(entity);

    this.logger.logWithContext(
      tutorialStatusLogs.updateOneComplete.replace({
        userId: userId,
        tutorialName: values.tutorialName,
      }),
      context,
    );

    return this.toTutorialStatus(saved);
  }

  private async findOwned(
    caller: Caller,
    id: string,
  ): Promise<TutorialStatusEntity> {
    // `own`: only the caller's row is found
    const entity = await secure(
      this.tutorialStatusRepository
        .createQueryBuilder('tutorial_status')
        .where('tutorial_status.id = :id', { id }),
      tutorialStatusRecipe,
      'readOne',
      caller,
    ).getOne();

    if (!entity) {
      this.logger.errorWithContext(
        tutorialStatusLogs.readOneNotFoundError.replace({ id }),
        '',
        {
          module: 'TutorialStatusService',
          method: 'findOwned',
          ...this.contextService.getLoggingContext(),
        },
      );
      throw new TutorialStatusNotFoundError(id);
    }

    return entity;
  }
}
