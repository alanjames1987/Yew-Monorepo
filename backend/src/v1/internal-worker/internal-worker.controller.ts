import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';

import { CredentialService } from '../../common/credential/credential.service';
import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';
import { IntegrationConfigService } from '../integration-config/integration-config.service';
import { UserIntegrationContentService } from '../user-integration-content/user-integration-content.service';
import { UserIntegrationService } from '../user-integration/user-integration.service';
import { TaskRunnerService } from '../../integration/_polling/task-runner.service';
import { ResultIngestQueue } from '../../integration/_polling/result-ingest.queue';
import type { TaskResultMessage } from '../../integration/_polling/task-result.service';

import { WorkerTokenGuard } from './worker-token.guard';
import {
  WorkerContentLookupDTO,
  WorkerIntegrationConfigDTO,
  WorkerKnownExternalIdsDTO,
  WorkerOAuthCompleteDTO,
  WorkerOAuthLockDTO,
  WorkerSyncStatusDTO,
  WorkerTaskEventDTO,
  WorkerUserIntegrationDTO,
} from './dto/request.dto';
import { GrantPublic } from '../../common/auth/grant.decorator';
import { systemCaller } from '../../common/permission/caller';

/**
 * Internal worker API (Epic Ur41rC5J, Phase 3 step 4): everything an
 * integration worker used to read or write in-process, so workers can run
 * in their own process / container (Phase 4) with no database access.
 * Guarded by WORKER_API_TOKEN; excluded from the public API docs.
 *
 *   content/exists, content/states, content/known-external-ids
 *       - the lookups integrations use to skip unchanged items and detect
 *         deletes (UserIntegrationContentLookup's three functions)
 *   integration-config  - per-user integration config injected per task
 *   sync-status         - reauth_required / error on task failure
 *   task-event          - task lifecycle events for the task ledger
 *   results             - apply a result synchronously (queue fallback)
 *   oauth/acquire|complete|release|status
 *       - CredentialService's refresh lock, driven step by step; the
 *         provider call itself runs in the worker
 */
@ApiExcludeController()
@UseGuards(WorkerTokenGuard)
@GrantPublic('Only workers call it, with the worker token')
@Controller({ version: '1', path: 'internal/worker' })
export class InternalWorkerController {
  constructor(
    private readonly contentService: UserIntegrationContentService,
    private readonly integrationConfigService: IntegrationConfigService,
    private readonly userIntegrationService: UserIntegrationService,
    private readonly credentialService: CredentialService,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
    private readonly taskRunner: TaskRunnerService,
    private readonly resultIngest: ResultIngestQueue,
  ) {}

  // A task lifecycle event from an integration worker (Phase 4): re-emitted
  // on this process's TaskRunnerService, where TaskMirrorService records it
  // in the task ledger exactly as it does in-process events.
  @Post('task-event')
  @HttpCode(HttpStatus.OK)
  taskEvent(@Body() body: WorkerTaskEventDTO): { ok: true } {
    const job = {
      id: String(body.job.id),
      data: body.job.data || {},
      attemptsMade: Number(body.job.attemptsMade || 0),
    };
    if (body.event === 'completed') {
      this.taskRunner.emit('completed', job, body.result);
    } else if (body.event === 'failed') {
      this.taskRunner.emit('failed', job, new Error(body.error || 'failed'));
    } else {
      this.taskRunner.emit(body.event, job);
    }
    return { ok: true };
  }

  // Applies a task result synchronously (Phase 4): the worker's fallback for
  // results too large for the ingest queue, or when enqueueing failed. Body
  // is the TaskResultMessage as-is (typed as a plain object so validation
  // doesn't strip it); this route accepts large bodies (see main.ts).
  @Post('results')
  @HttpCode(HttpStatus.OK)
  async results(@Body() body: Record<string, any>): Promise<{ applied: true }> {
    const message = body as TaskResultMessage;
    if (
      typeof message?.jobId !== 'string' ||
      typeof message?.userIntegrationId !== 'string' ||
      !Array.isArray(message?.output)
    ) {
      throw new BadRequestException(
        'results requires jobId, userIntegrationId and output[]',
      );
    }
    // Same jobId as the task that produced it, so the apply's log lines tie
    // back to it - as the queued path does.
    await ContextService.runBackgroundJob(
      { jobId: message.jobId, userId: message.jobData?.userId },
      () => this.resultIngest.apply(message),
    );
    return { applied: true };
  }

  @Post('content/exists')
  @HttpCode(HttpStatus.OK)
  async contentExists(
    @Body() body: WorkerContentLookupDTO,
  ): Promise<{ externalIds: string[] }> {
    if (body.externalIds.length === 0) {
      return { externalIds: [] };
    }
    const { results } = await this.contentService.readMany({
      caller: systemCaller('a worker, through the worker token'),
      inUserIntegrationIds: [body.userIntegrationId],
      inExternalIds: body.externalIds,
    });
    return {
      externalIds: results
        .map((result) => result.externalId)
        .filter((id): id is string => Boolean(id)),
    };
  }

  @Post('content/states')
  @HttpCode(HttpStatus.OK)
  async contentStates(@Body() body: WorkerContentLookupDTO): Promise<{
    states: Array<{
      externalId: string;
      externalTimestamp: Date | null;
      createdAt: Date | null;
      content: Record<string, any>;
      searchableText: string | null;
    }>;
  }> {
    if (body.externalIds.length === 0) {
      return { states: [] };
    }
    const latest = await this.contentService.readLatestByExternalIds({
      userIntegrationId: body.userIntegrationId,
      externalIds: body.externalIds,
    });
    return {
      states: Array.from(latest.entries()).map(([externalId, record]) => ({
        externalId,
        externalTimestamp: record.externalTimestamp,
        createdAt: record.createdAt,
        content: record.content,
        searchableText: record.searchableText,
      })),
    };
  }

  @Post('content/known-external-ids')
  @HttpCode(HttpStatus.OK)
  async knownExternalIds(
    @Body() body: WorkerKnownExternalIdsDTO,
  ): Promise<{ externalIds: string[] }> {
    const ids = await this.contentService.readKnownExternalIdsByPrefix({
      userIntegrationId: body.userIntegrationId,
      prefix: body.prefix,
    });
    return { externalIds: Array.from(ids) };
  }

  @Post('integration-config')
  @HttpCode(HttpStatus.OK)
  async integrationConfig(
    @Body() body: WorkerIntegrationConfigDTO,
  ): Promise<{ config: Record<string, any> }> {
    // The integration's organization (Trello ejNdM3Ei). A worker from before
    // that sends no integration, and gets the owner's oldest config for the
    // domain instead.
    const organizationId = body.userIntegrationId
      ? (
          await this.userIntegrationService.readOnePolling(
            body.userIntegrationId,
          )
        ).organizationId
      : null;
    const config =
      await this.integrationConfigService.getCredentialsForInjection(
        body.userId,
        organizationId,
        body.integrationDomain,
      );
    return { config: config || {} };
  }

  @Post('sync-status')
  @HttpCode(HttpStatus.OK)
  async syncStatus(@Body() body: WorkerSyncStatusDTO): Promise<{ ok: true }> {
    await this.userIntegrationService.updateOne({
      caller: systemCaller('a worker, through the worker token'),
      id: body.userIntegrationId,
      syncStatus: body.syncStatus,
    });
    this.logger.logWithContext(
      `Worker set syncStatus ${body.syncStatus} for user-integration ${body.userIntegrationId}`,
      {
        module: 'InternalWorkerController',
        method: 'syncStatus',
        ...this.contextService.getLoggingContext(),
        userIntegrationId: body.userIntegrationId,
        syncStatus: body.syncStatus,
      },
    );
    return { ok: true };
  }

  @Post('oauth/acquire')
  @HttpCode(HttpStatus.OK)
  async oauthAcquire(@Body() body: WorkerUserIntegrationDTO): Promise<{
    acquired: boolean;
    lockValue?: string;
    credentials?: Record<string, any>;
  }> {
    const lock = await this.credentialService.tryAcquireRefreshLock(
      body.userIntegrationId,
    );
    return lock ? { acquired: true, ...lock } : { acquired: false };
  }

  @Post('oauth/complete')
  @HttpCode(HttpStatus.OK)
  async oauthComplete(
    @Body() body: WorkerOAuthCompleteDTO,
  ): Promise<{ saved: boolean }> {
    const saved = await this.credentialService.completeRefresh(
      body.userIntegrationId,
      body.lockValue,
      body.credentials,
    );
    return { saved };
  }

  @Post('oauth/release')
  @HttpCode(HttpStatus.OK)
  async oauthRelease(@Body() body: WorkerOAuthLockDTO): Promise<{ ok: true }> {
    await this.credentialService.releaseRefreshLock(
      body.userIntegrationId,
      body.lockValue,
    );
    return { ok: true };
  }

  // While another task holds the lock: { locked: true }. Once released:
  // { locked: false, credentials } - the freshly refreshed credentials.
  @Post('oauth/status')
  @HttpCode(HttpStatus.OK)
  async oauthStatus(@Body() body: WorkerUserIntegrationDTO): Promise<{
    locked: boolean;
    credentials?: Record<string, any>;
  }> {
    if (await this.credentialService.isRefreshLocked(body.userIntegrationId)) {
      return { locked: true };
    }
    return {
      locked: false,
      credentials: await this.credentialService.readCredentials(
        body.userIntegrationId,
      ),
    };
  }
}
