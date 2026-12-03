import {
  Controller,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';

import { AuthorizationGuard } from '../../common/auth/authorization.guard';
import {
  HasGrantAction,
  HasGrantResource,
} from '../../common/auth/grant.decorator';
import { BaseRequest } from '../../common/dto/requests';

import { UserIntegrationService } from '../user-integration/user-integration.service';
import { UserIntegrationNotFoundError } from '../user-integration/user-integration.error';
import { PollingProducer } from '../../integration/_polling/polling.producer';
import { callerOf } from '../../common/permission/caller';

// Force re-sync (Trello eIoT1kGG). A single action endpoint, deliberately in
// its own module rather than on UserIntegrationController: the handler needs
// PollingProducer, which lives in PollingModule, and PollingModule already
// imports UserIntegrationModule - injecting the producer into
// UserIntegrationController would make that a circular dependency. Same shape
// as the reindex endpoint (its own producer, one POST action), except reindex
// only re-embeds content already stored locally, whereas this re-pulls every
// item from the external source and then re-embeds what changed.
@ApiTags('User Integration Resync')
@UseGuards(AuthorizationGuard)
// Syncing is an action on the integration itself
@HasGrantResource('userIntegration')
@Controller({
  version: '1',
  path: 'user-integration',
})
export class UserIntegrationResyncController {
  constructor(
    private readonly userIntegrationService: UserIntegrationService,
    private readonly pollingProducer: PollingProducer,
  ) {}

  // Queues a full re-pull of this integration from its source, bypassing each
  // integration's "already have this" skip logic (Jellyfin Etag, crawler/FTP
  // refreshMode, Gmail historyId + existence filter, Calendar sync token).
  // Async: only enqueues the forced `start` task and returns - the worker
  // fans out the rest through the normal task-runner pipeline.
  @Post('resync/:userIntegrationId')
  @HttpCode(HttpStatus.OK)
  @HasGrantAction('sync')
  async resync(
    @Req() req: BaseRequest,
    @Param('userIntegrationId') userIntegrationId: string,
  ): Promise<{ queued: boolean }> {
    try {
      // Ownership check - throws UserIntegrationNotFoundError if this
      // integration isn't the caller's (it omits credentials).
      await this.userIntegrationService.readOne({
        caller: callerOf(req),
        id: userIntegrationId,
      });

      // Re-read WITH credentials for the enqueue - the forced job needs the
      // same credential/config/syncState snapshot a normal poll would carry.
      const integration =
        await this.userIntegrationService.readOnePolling(userIntegrationId);

      // false when a forced start is already live for this integration.
      const queued =
        await this.pollingProducer.createForcedPollTask(integration);

      return { queued };
    } catch (error) {
      if (error instanceof UserIntegrationNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  // On-demand normal sync (HWv2Byly): runs the same `start` task the polling
  // timer would, right now - so it only picks up what's new, honouring each
  // integration's own skip logic (unlike resync above). Shares the timer's
  // dedup: if a `start` is already queued or running for this integration,
  // nothing new is queued and `queued` is false. When the run finishes, the
  // processor resets nextSyncAt from now, as for a timed run.
  @Post('sync/:userIntegrationId')
  @HttpCode(HttpStatus.OK)
  @HasGrantAction('sync')
  async sync(
    @Req() req: BaseRequest,
    @Param('userIntegrationId') userIntegrationId: string,
  ): Promise<{ queued: boolean }> {
    try {
      await this.userIntegrationService.readOne({
        caller: callerOf(req),
        id: userIntegrationId,
      });

      const integration =
        await this.userIntegrationService.readOnePolling(userIntegrationId);

      const queued =
        await this.pollingProducer.createInitialPollTask(integration);

      return { queued };
    } catch (error) {
      if (error instanceof UserIntegrationNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }
}
