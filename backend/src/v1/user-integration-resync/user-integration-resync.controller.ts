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
import { BaseRequest } from '../../common/dto/requests';

import { UserIntegrationService } from '../user-integration/user-integration.service';
import { UserIntegrationNotFoundError } from '../user-integration/user-integration.error';
import { PollingProducer } from '../../integration/_polling/polling.producer';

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
  async resync(
    @Req() req: BaseRequest,
    @Param('userIntegrationId') userIntegrationId: string,
  ): Promise<{ queued: boolean }> {
    try {
      // Ownership check - throws UserIntegrationNotFoundError if this
      // integration isn't the caller's (it omits credentials).
      await this.userIntegrationService.readOne({
        user: { id: req.user.id },
        id: userIntegrationId,
      });

      // Re-read WITH credentials for the enqueue - the forced job needs the
      // same credential/config/syncState snapshot a normal poll would carry.
      const integration =
        await this.userIntegrationService.readOnePolling(userIntegrationId);

      await this.pollingProducer.createForcedPollTask(integration);

      return { queued: true };
    } catch (error) {
      if (error instanceof UserIntegrationNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }
}
