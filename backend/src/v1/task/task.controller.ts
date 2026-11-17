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
import { BaseRequest } from '../../common/dto/requests';

import { TaskService } from './task.service';

import { TaskNotFoundError } from './task.error';

import { TaskReadManyQueryDTO } from './dto/request.dto';

import {
  TaskReadManyResponseDTO,
  TaskReadOneResponseDTO,
} from './dto/response.dto';

// Read-only. Tasks are written internally by TaskMirrorService off Bull events;
// there is no create/update/delete. The live view (queued/active) and the
// history view (completed/failed/stalled) are the same list filtered by
// inStatuses. Scoped to the authenticated user.
@ApiTags('User Integration Content Task')
@UseGuards(AuthorizationGuard)
@Controller({
  version: '1',
  path: 'user-integration-content-task',
})
export class TaskController {
  constructor(private readonly taskService: TaskService) {}

  @Get()
  @ApiOkResponse({ type: TaskReadManyResponseDTO })
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: TaskReadManyQueryDTO,
  ): Promise<TaskReadManyResponseDTO> {
    const { total, results } = await this.taskService.readMany({
      userId: req.user.id,
      ...query,
    });

    return new TaskReadManyResponseDTO({
      query,
      pagination: { total },
      results,
    });
  }

  @Get(':id')
  @ApiOkResponse({ type: TaskReadOneResponseDTO })
  async readOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
  ): Promise<TaskReadOneResponseDTO> {
    try {
      const result = await this.taskService.readOne(req.user.id, id);
      return new TaskReadOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof TaskNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }
}
