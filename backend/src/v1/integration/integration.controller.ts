import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  // Inject,
  NotFoundException,
  Param,
  Query,
  Req,
  // Res,
  // UseGuards,
} from '@nestjs/common';

import {
  ApiOkResponse,
  // ApiResponse,
  ApiParam,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';

// import { Response } from 'express';

// system libs

// import { AuthorizationGuard } from '../../auth/authorization.guard';

import { BaseRequest } from '../../dto/requests';

// config

// services

import { IntegrationService } from './integration.service';

// DTOs

@ApiTags('Integration')
// @UseGuards(AuthorizationGuard)
@Controller({
  version: '1',
  path: 'integration',
})
export class IntegrationController {

  constructor(private readonly integrationService: IntegrationService) {}

  @Get()
  @ApiQuery({ type: Object })
  @ApiOkResponse({ type: Object })
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: any,
  ): Promise<any> {
    const { total, results } = await this.integrationService.readMany({
      user: req.user,
      dto: query,
    });

    // return new UserIntegrationGmailReadManyResponseDTO({
    //   query: query,
    //   total: total,
    //   results: results,
    // });

    return {
      query: query,
      total: total,
      results: results,
    };
  }

  // @Get(':id')
  // @ApiParam({ name: 'id', type: String })
  // @ApiOkResponse({ type: UserIntegrationGmailReadOneResponseDTO })
  // async readOne(
  //   @Req() req: BaseRequest,
  //   @Param('id') _id: string,
  // ): Promise<UserIntegrationGmailReadOneResponseDTO | any> {
  //   const result = await this.userIntegrationGmailService.readOne({
  //     user: req.user,
  //     _id: _id,
  //   });

  //   if (!result) {
  //     throw new NotFoundException(`record with id ${_id} not found`);
  //   }

  //   return new UserIntegrationGmailReadOneResponseDTO({
  //     result: result,
  //   });
  // }
}
