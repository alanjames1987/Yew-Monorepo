import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';

import {
  TASK_EVENTS,
  TaskEvent,
} from '../../../integration/_polling/task-event';

import { UserIntegrationSyncStatus } from '../../user-integration/entities/user-integration.entity';

// Request bodies for the internal worker API (/v1/internal/worker/*). Not
// part of the public API docs.

const MAX_EXTERNAL_IDS = 10000;

export class WorkerUserIntegrationDTO {
  @IsUUID()
  public userIntegrationId: string;
}

export class WorkerContentLookupDTO extends WorkerUserIntegrationDTO {
  @IsArray()
  @ArrayMaxSize(MAX_EXTERNAL_IDS)
  @IsString({ each: true })
  public externalIds: string[];
}

export class WorkerKnownExternalIdsDTO extends WorkerUserIntegrationDTO {
  @IsString()
  @IsNotEmpty()
  public prefix: string;
}

export class WorkerIntegrationConfigDTO {
  @IsUUID()
  public userId: string;

  // The integration the task runs for: its organization picks the config
  // (Trello ejNdM3Ei). Optional only so a worker from before that change
  // keeps working until it's updated.
  @IsOptional()
  @IsUUID()
  public userIntegrationId?: string;

  @IsString()
  @IsNotEmpty()
  public integrationDomain: string;
}

// Only the two statuses the task runner sets on failure.
export class WorkerSyncStatusDTO extends WorkerUserIntegrationDTO {
  @IsIn([
    UserIntegrationSyncStatus.REAUTH_REQUIRED,
    UserIntegrationSyncStatus.ERROR,
  ])
  public syncStatus: UserIntegrationSyncStatus;
}

export class WorkerOAuthLockDTO extends WorkerUserIntegrationDTO {
  @IsString()
  @IsNotEmpty()
  public lockValue: string;
}

// A task lifecycle event forwarded by an integration worker. `job` is the
// task-runner job ({ id, data, attemptsMade }) with secrets already stripped.
export class WorkerTaskEventDTO {
  @IsIn([...TASK_EVENTS])
  public event: TaskEvent;

  @IsObject()
  public job: { id: string; data: Record<string, any>; attemptsMade: number };

  @IsOptional()
  @IsObject()
  public result?: Record<string, any>;

  @IsOptional()
  @IsString()
  public error?: string;
}

export class WorkerOAuthCompleteDTO extends WorkerOAuthLockDTO {
  @IsObject()
  public credentials: Record<string, any>;
}
