import {
  Body,
  Controller,
  ConflictException,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';

import {
  ApiBody,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiTags,
} from '@nestjs/swagger';

import { AuthorizationGuard } from '../../common/auth/authorization.guard';
import { BaseRequest } from '../../common/dto/requests';

import { TutorialStatusService } from './tutorial-status.service';

import {
  TutorialStatusAlreadyExistsError,
  TutorialStatusNotFoundByTutorialNameError,
  TutorialStatusNotFoundError,
} from './tutorial-status.error';

import {
  TutorialStatusCreateOneBodyDTO,
  TutorialStatusReadManyQueryDTO,
  TutorialStatusUpdateOneBodyDTO,
} from './dto/request.dto';

import {
  TutorialStatusCreateOneResponseDTO,
  TutorialStatusReadManyResponseDTO,
  TutorialStatusReadMeResponseDTO,
  TutorialStatusReadOneResponseDTO,
  TutorialStatusUpdateOneResponseDTO,
} from './dto/response.dto';
import { GrantPublic } from '../../common/auth/grant.decorator';
import { callerOf } from '../../common/permission/caller';
import { AnyOrganization } from '../../common/organization/organization-scope';

// Progress is the person's own, the same in every organization, so no
// route here runs in one: organizationId is ignored
@ApiTags('Tutorial Status')
@UseGuards(AuthorizationGuard)
@GrantPublic('Only your own tutorial progress')
@AnyOrganization()
@Controller({
  version: '1',
  path: 'tutorial-status',
})
export class TutorialStatusController {
  constructor(private readonly tutorialStatusService: TutorialStatusService) {}

  @Post()
  @ApiBody({ type: TutorialStatusCreateOneBodyDTO })
  @ApiCreatedResponse({ type: TutorialStatusCreateOneResponseDTO })
  async createOne(
    @Req() req: BaseRequest,
    @Body() body: TutorialStatusCreateOneBodyDTO,
  ): Promise<TutorialStatusCreateOneResponseDTO> {
    try {
      const result = await this.tutorialStatusService.createOne({
        caller: callerOf(req),
        tutorialName: body.tutorialName,
        lastStep: body.lastStep,
        status: body.status,
      });

      return new TutorialStatusCreateOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof TutorialStatusAlreadyExistsError) {
        throw new ConflictException(error.message);
      }
      throw error;
    }
  }

  @Get()
  @ApiOkResponse({ type: TutorialStatusReadManyResponseDTO })
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: TutorialStatusReadManyQueryDTO,
  ): Promise<TutorialStatusReadManyResponseDTO> {
    const { total, results } = await this.tutorialStatusService.readMany({
      caller: callerOf(req),
      ...query,
    });

    return new TutorialStatusReadManyResponseDTO({
      query,
      pagination: { total },
      results,
    });
  }

  // Declared before ':id' - a static route would otherwise be captured by
  // the dynamic param route (same ordering as UserController's 'me').
  @Get('me')
  @ApiOkResponse({ type: TutorialStatusReadMeResponseDTO })
  async readMe(
    @Req() req: BaseRequest,
  ): Promise<TutorialStatusReadMeResponseDTO> {
    const results = await this.tutorialStatusService.readMe(callerOf(req));

    return new TutorialStatusReadMeResponseDTO({
      pagination: { total: results.length },
      results,
    });
  }

  @Get(':id')
  @ApiOkResponse({ type: TutorialStatusReadOneResponseDTO })
  async readOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
  ): Promise<TutorialStatusReadOneResponseDTO> {
    try {
      const result = await this.tutorialStatusService.readOne(
        callerOf(req),
        id,
      );
      return new TutorialStatusReadOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof TutorialStatusNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  @Patch(':tutorialName')
  @ApiBody({ type: TutorialStatusUpdateOneBodyDTO })
  @ApiOkResponse({ type: TutorialStatusUpdateOneResponseDTO })
  async updateOne(
    @Req() req: BaseRequest,
    @Param('tutorialName') tutorialName: string,
    @Body() body: TutorialStatusUpdateOneBodyDTO,
  ): Promise<TutorialStatusUpdateOneResponseDTO> {
    try {
      const result = await this.tutorialStatusService.updateOne({
        caller: callerOf(req),
        tutorialName,
        lastStep: body.lastStep,
        status: body.status,
      });

      return new TutorialStatusUpdateOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof TutorialStatusNotFoundByTutorialNameError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }
}
