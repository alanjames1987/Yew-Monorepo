import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Delete,
  Query,
  Req,
  HttpCode,
  NotFoundException,
  UseGuards,
} from '@nestjs/common';

import {
  ApiBody,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiParam,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';

// system libs

import { AuthorizationGuard } from '../../auth/authorization.guard';

import { BaseRequest } from '../../dto/requests';

// services

import { SessionService } from './session.service';

// DTOs

import {
  SessionCreateOneBodyDTO,
  SessionCreateOneResponseDTO,
} from './dto/create-one.dto';

import { SessionReadOneResponseDTO } from './dto/read-one.dto';

import {
  SessionReadManyQueryDTO,
  SessionReadManyResponseDTO,
} from './dto/read-many.dto';

@ApiTags('Session')
@Controller({
  version: '1',
  path: 'session',
})
export class SessionController {
  constructor(private readonly sessionService: SessionService) {}

  @Post()
  @ApiBody({ type: SessionCreateOneBodyDTO })
  @ApiCreatedResponse({ type: SessionCreateOneResponseDTO })
  async createOne(
    @Body() body: SessionCreateOneBodyDTO,
    @Req() req: any,
  ): Promise<SessionCreateOneResponseDTO | any> {
    const result = await this.sessionService.createOne({
      dto: body,
      sessionId: req.sessionID,
    });

    if (!result) {
      // TODO: throw error
    }

    // set the userId in the session
    req.session.userId = result.userId.toString();

    return new SessionCreateOneResponseDTO({
      result: result,
    });
  }

  @Get()
  @UseGuards(AuthorizationGuard)
  @ApiQuery({ type: SessionReadManyQueryDTO })
  @ApiOkResponse({ type: SessionReadManyResponseDTO })
  async readMany(
    @Query() query: SessionReadManyQueryDTO,
    @Req() req: BaseRequest,
  ): Promise<SessionReadManyResponseDTO | any> {
    const { total, results } = await this.sessionService.readMany({
      user: req.user,
      dto: query,
    });

    return new SessionReadManyResponseDTO({
      query: query,
      total: total,
      results: results,
    });
  }

  @Get(':id')
  @UseGuards(AuthorizationGuard)
  @ApiParam({ name: 'id', type: String })
  @ApiOkResponse({ type: SessionReadOneResponseDTO })
  async readOne(
    @Param('id') _id: string,
    @Req() req: BaseRequest,
  ): Promise<SessionReadOneResponseDTO | any> {
    const result = await this.sessionService.readOne({
      user: req.user,
      _id: _id,
    });

    if (!result) {
      throw new NotFoundException(`record with id ${_id} not found`);
    }

    return new SessionReadOneResponseDTO({
      result: result,
    });
  }

  @Delete(':id')
  @UseGuards(AuthorizationGuard)
  @ApiParam({ name: 'id', type: String })
  @HttpCode(204)
  async deleteOne(
    @Param('id') _id: string,
    @Req() req: BaseRequest,
  ): Promise<void | any> {
    await this.sessionService.deleteOne({
      user: req.user,
      _id: _id,
    });
  }
}
