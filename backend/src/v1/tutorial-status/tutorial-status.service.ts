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
  userId: string;
  tutorialName: string;
  lastStep?: string;
  status?: TutorialProgressStatus;
}

export interface TutorialStatusUpdateOneInput {
  userId: string;
  tutorialName: string;
  lastStep?: string | null;
  status?: TutorialProgressStatus;
}

export interface TutorialStatusReadManyInput extends BaseReadManyInput {
  userId: string;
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
    const context: LogContext = {
      module: 'TutorialStatusService',
      method: 'createOne',
      ...this.contextService.getLoggingContext(),
      userId: values.userId,
    };

    this.logger.logWithContext(
      tutorialStatusLogs.createOneStarting.replace({
        userId: values.userId,
        tutorialName: values.tutorialName,
      }),
      context,
    );

    const entity = this.tutorialStatusRepository.create({
      userId: values.userId,
      tutorialName: values.tutorialName,
      lastStep: values.lastStep ?? null,
      status: values.status ?? TutorialProgressStatus.IN_PROGRESS,
    });

    try {
      const saved = await this.tutorialStatusRepository.save(entity);

      this.logger.logWithContext(
        tutorialStatusLogs.createOneComplete.replace({
          id: saved.id,
          userId: values.userId,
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
            userId: values.userId,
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
      userId: values.userId,
    };

    this.logger.logWithContext(
      tutorialStatusLogs.readManyStarting.replace({ userId: values.userId }),
      context,
    );

    const qb =
      this.tutorialStatusRepository.createQueryBuilder('tutorial_status');
    qb.where('tutorial_status.user_id = :userId', { userId: values.userId });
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

  async readOne(userId: string, id: string): Promise<TutorialStatus> {
    const entity = await this.findOwned(userId, id);
    return this.toTutorialStatus(entity);
  }

  // All of the caller's rows, unpaginated - what the frontend calls at
  // login to decide which tutorials to auto-start.
  async readMe(userId: string): Promise<TutorialStatus[]> {
    const entities = await this.tutorialStatusRepository.find({
      where: { userId },
    });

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
    const context = {
      module: 'TutorialStatusService',
      method: 'updateOne',
      ...this.contextService.getLoggingContext(),
      userId: values.userId,
    };

    const entity = await this.tutorialStatusRepository.findOne({
      where: { userId: values.userId, tutorialName: values.tutorialName },
    });

    if (!entity) {
      this.logger.errorWithContext(
        tutorialStatusLogs.updateOneNotFoundError.replace({
          userId: values.userId,
          tutorialName: values.tutorialName,
        }),
        '',
        context,
      );
      throw new TutorialStatusNotFoundByTutorialNameError(
        values.userId,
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
        userId: values.userId,
        tutorialName: values.tutorialName,
      }),
      context,
    );

    return this.toTutorialStatus(saved);
  }

  private async findOwned(
    userId: string,
    id: string,
  ): Promise<TutorialStatusEntity> {
    const entity = await this.tutorialStatusRepository.findOne({
      where: { id, userId },
    });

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
