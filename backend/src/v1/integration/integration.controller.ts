import {
  BadRequestException,
  Controller,
  Get,
  NotFoundException,
  Param,
  Query,
  Req,
  Res,
} from '@nestjs/common';

import { ApiOkResponse, ApiParam, ApiQuery, ApiTags } from '@nestjs/swagger';

import { Response } from 'express';

import { BaseRequest } from '../../dto/requests';

import {
  IntegrationNotFoundError,
  IntegrationManifestNotFoundError,
  IntegrationManifestParseError,
  IntegrationIconNotFoundError,
} from './integration.error';

import {
  IntegrationService,
} from './integration.service';

import { IntegrationReadManyQueryDTO } from './dto/request.dto';

import {
  IntegrationReadManyResponseDTO,
  IntegrationReadOneResponseDTO,
} from './dto/response.dto';

@ApiTags('Integration')
@Controller({
  version: '1',
  path: 'integration',
})
export class IntegrationController {
  constructor(private readonly integrationService: IntegrationService) {}

  @Get()
  @ApiQuery({ type: IntegrationReadManyQueryDTO })
  @ApiOkResponse({ type: IntegrationReadManyResponseDTO })
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: IntegrationReadManyQueryDTO,
  ): Promise<IntegrationReadManyResponseDTO> {
    const { total, results } = await this.integrationService.readMany({
      user: req.user,
      requestId: req.requestId,
      userId: req.user?._id,
      traceId: req.traceId,
      spanId: req.spanId,
      filter: query.filter,
      skip: query.skip,
      limit: query.limit,
      sortKey: query.sortKey,
      sortValue: query.sortValue,
    });

    return new IntegrationReadManyResponseDTO({
      query: query,
      total: total,
      results: results,
    });
  }

  @Get(':domain')
  @ApiParam({
    name: 'domain',
    type: String,
    description:
      'Integration domain (snake_case identifier, e.g., "gmail", "google_drive")',
    example: 'gmail',
  })
  @ApiOkResponse({ type: IntegrationReadOneResponseDTO })
  async readOne(
    @Req() req: BaseRequest,
    @Param('domain') domain: string,
  ): Promise<IntegrationReadOneResponseDTO> {
    try {
      const result = await this.integrationService.readOne({
        user: req.user,
        requestId: req.requestId,
        userId: req.user?._id,
        traceId: req.traceId,
        spanId: req.spanId,
        domain: domain,
      });

      return new IntegrationReadOneResponseDTO({
        result: result,
      });
    } catch (error) {
      if (error instanceof IntegrationNotFoundError) {
        throw new NotFoundException(error.message);
      }
      if (error instanceof IntegrationManifestNotFoundError) {
        throw new NotFoundException(error.message);
      }
      if (error instanceof IntegrationManifestParseError) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
  }

  @Get(':domain/icon.png')
  @ApiParam({
    name: 'domain',
    type: String,
    description: 'Integration domain (snake_case identifier)',
    example: 'gmail',
  })
  @ApiOkResponse({
    description: 'Integration icon image',
    content: {
      'image/png': {
        schema: {
          type: 'string',
          format: 'binary',
        },
      },
    },
  })
  async readOneIcon(
    @Req() req: BaseRequest,
    @Param('domain') domain: string,
    @Res() res: Response,
  ): Promise<void> {
    try {
      const iconBuffer = await this.integrationService.readOneIcon({
        user: req.user,
        requestId: req.requestId,
        userId: req.user?._id,
        traceId: req.traceId,
        spanId: req.spanId,
        domain: domain,
      });

      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(iconBuffer);
    } catch (error) {
      if (error instanceof IntegrationIconNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }
}
