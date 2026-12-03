import {
  Controller,
  Get,
  NotFoundException,
  Param,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';

import { ApiOkResponse, ApiTags } from '@nestjs/swagger';

import { AuthorizationGuard } from '../../common/auth/authorization.guard';
import {
  HasGrantAction,
  HasGrantResource,
} from '../../common/auth/grant.decorator';
import { BaseRequest } from '../../common/dto/requests';

import { UserIntegrationContentTaskService } from './user-integration-content-task.service';

import { UserIntegrationContentTaskNotFoundError } from './user-integration-content-task.error';

import { UserIntegrationContentTaskReadManyQueryDTO } from './dto/request.dto';

import {
  UserIntegrationContentTaskReadManyResponseDTO,
  UserIntegrationContentTaskReadOneResponseDTO,
} from './dto/response.dto';
import { callerOf } from '../../common/permission/caller';

// Read-only. Tasks are written internally by TaskMirrorService off Bull events;
// there is no create/update/delete. The live view (queued/active) and the
// history view (completed/failed/stalled) are the same list filtered by
// inStatuses. Scoped to the authenticated user.
@ApiTags('User Integration Content Task')
@UseGuards(AuthorizationGuard)
@HasGrantResource('userIntegrationContentTask')
@Controller({
  version: '1',
  path: 'user-integration-content-task',
})
export class UserIntegrationContentTaskController {
  constructor(
    private readonly taskService: UserIntegrationContentTaskService,
  ) {}

  @Get()
  @ApiOkResponse({ type: UserIntegrationContentTaskReadManyResponseDTO })
  @HasGrantAction('readMany')
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: UserIntegrationContentTaskReadManyQueryDTO,
  ): Promise<UserIntegrationContentTaskReadManyResponseDTO> {
    const { total, results } = await this.taskService.readMany({
      caller: callerOf(req),
      ...query,
    });

    return new UserIntegrationContentTaskReadManyResponseDTO({
      query,
      pagination: { total },
      results,
    });
  }

  @Get(':id')
  @ApiOkResponse({ type: UserIntegrationContentTaskReadOneResponseDTO })
  @HasGrantAction('readOne')
  async readOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
  ): Promise<UserIntegrationContentTaskReadOneResponseDTO> {
    try {
      const result = await this.taskService.readOne(callerOf(req), id);
      return new UserIntegrationContentTaskReadOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof UserIntegrationContentTaskNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }
}
