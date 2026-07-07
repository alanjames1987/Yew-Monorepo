import { Controller, Get, NotFoundException, Query } from '@nestjs/common';
import { ApiOkResponse, ApiQuery, ApiTags } from '@nestjs/swagger';

import { NODE_ENV } from '../../common/config/secrets';

import { UserIntegrationService } from './user-integration.service';

import { UserIntegrationDebugReadManyTasksQueuedQueryDTO } from './dto/request.dto';

import {
  UserIntegrationDebugReadManyPollingDueResponseDTO,
  UserIntegrationDebugReadManyTasksQueuedResponseDTO,
} from './dto/response.dto';

// No AuthorizationGuard on this controller - these routes are dev-only
// (404 outside NODE_ENV=development below) rather than session-gated, so
// they're split out from UserIntegrationController to avoid special-casing
// its class-level @UseGuards(AuthorizationGuard).
@ApiTags('User Integration Debug')
@Controller({
  version: '1',
  path: 'user-integration',
})
export class UserIntegrationDebugController {
  constructor(
    private readonly userIntegrationService: UserIntegrationService,
  ) {}

  @Get('debug/polling-due')
  @ApiOkResponse({ type: UserIntegrationDebugReadManyPollingDueResponseDTO })
  async debugReadManyPollingDue(): Promise<UserIntegrationDebugReadManyPollingDueResponseDTO> {
    if (NODE_ENV !== 'development') {
      throw new NotFoundException(
        'This endpoint is only available in development mode',
      );
    }

    const { query, total, results } =
      await this.userIntegrationService.debugReadManyPollingDue();

    return new UserIntegrationDebugReadManyPollingDueResponseDTO({
      query,
      pagination: { total },
      results,
    });
  }

  @Get('debug/tasks-queued')
  @ApiQuery({ type: UserIntegrationDebugReadManyTasksQueuedQueryDTO })
  @ApiOkResponse({ type: UserIntegrationDebugReadManyTasksQueuedResponseDTO })
  async debugReadManyTasksQueued(
    @Query() query: UserIntegrationDebugReadManyTasksQueuedQueryDTO,
  ): Promise<UserIntegrationDebugReadManyTasksQueuedResponseDTO> {
    if (NODE_ENV !== 'development') {
      throw new NotFoundException(
        'This endpoint is only available in development mode',
      );
    }

    const { total, results } =
      await this.userIntegrationService.debugReadManyTasksQueued({
        skip: query.skip ?? 0,
        limit: query.limit ?? 10,
      });

    return new UserIntegrationDebugReadManyTasksQueuedResponseDTO({
      query,
      pagination: { total },
      results,
    });
  }
}
