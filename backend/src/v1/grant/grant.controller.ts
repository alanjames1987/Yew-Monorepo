import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';

import { AuthorizationGuard } from '../../common/auth/authorization.guard';
import { BaseRequest } from '../../common/dto/requests';

import { GrantService } from './grant.service';

import { GrantReadMeQueryDTO } from './dto/request.dto';
import { GrantReadMeResponseDTO } from './dto/response.dto';
import { GrantPublic } from '../../common/auth/grant.decorator';
import { callerOf } from '../../common/permission/caller';

// Everyone can read their own grants, so no grant is needed here
@ApiTags('Grant')
@UseGuards(AuthorizationGuard)
@GrantPublic('Only your own grants')
@Controller({
  version: '1',
  path: 'grant',
})
export class GrantController {
  constructor(private readonly grantService: GrantService) {}

  @Get('me')
  @ApiOkResponse({ type: GrantReadMeResponseDTO })
  async readMe(
    @Req() req: BaseRequest,
    @Query() query: GrantReadMeQueryDTO,
  ): Promise<GrantReadMeResponseDTO> {
    const { total, results } = await this.grantService.readMe({
      ...query,
      caller: callerOf(req),
    });

    return new GrantReadMeResponseDTO({
      query,
      pagination: { total },
      results,
    });
  }
}
