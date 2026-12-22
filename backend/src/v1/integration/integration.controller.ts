import {
  Controller,
  Get,
  NotFoundException,
  Param,
  Query,
  Res,
} from '@nestjs/common';

import { ApiOkResponse, ApiParam, ApiTags } from '@nestjs/swagger';

import { Response } from 'express';

import {
  IntegrationNotFoundError,
  IntegrationIconNotFoundError,
} from './integration.error';

import { IntegrationService } from './integration.service';

import { IntegrationReadManyQueryDTO } from './dto/request.dto';

import {
  IntegrationReadManyResponseDTO,
  IntegrationReadOneResponseDTO,
} from './dto/response.dto';
import { GrantPublic } from '../../common/auth/grant.decorator';

@ApiTags('Integration')
// Open to anyone, signed in or not: the website lists the integrations from
// here. It's only the manifests, the same on every install.
@GrantPublic('The list of integration types is the same for everyone')
@Controller({
  version: '1',
  path: 'integration',
})
export class IntegrationController {
  constructor(private readonly integrationService: IntegrationService) {}

  @Get()
  @ApiOkResponse({ type: IntegrationReadManyResponseDTO })
  async readMany(
    @Query() query: IntegrationReadManyQueryDTO,
  ): Promise<IntegrationReadManyResponseDTO> {
    // Context (requestId, userId, traceId, spanId) automatically available via ContextService
    const { total, results } = await this.integrationService.readMany({
      q: query.q,
      inDomains: query.inDomains,
      ninDomains: query.ninDomains,
      skip: query.skip,
      limit: query.limit,
      sortKey: query.sortKey,
      sortValue: query.sortValue,
    });

    return new IntegrationReadManyResponseDTO({
      query: query,
      pagination: { total },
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
    @Param('domain') domain: string,
  ): Promise<IntegrationReadOneResponseDTO> {
    try {
      // Context (requestId, userId, traceId, spanId) automatically available via ContextService
      const result = await this.integrationService.readOne({
        domain: domain,
      });

      return new IntegrationReadOneResponseDTO({
        result: result,
      });
    } catch (error) {
      if (error instanceof IntegrationNotFoundError) {
        throw new NotFoundException(error.message);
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
    @Param('domain') domain: string,
    @Res() res: Response,
  ): Promise<void> {
    try {
      // Context (requestId, userId, traceId, spanId) automatically available via ContextService
      const iconBuffer = await this.integrationService.readOneIcon({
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
