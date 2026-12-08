import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Patch,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';

import { ApiBody, ApiOkResponse, ApiTags } from '@nestjs/swagger';

import { AuthorizationGuard } from '../../common/auth/authorization.guard';
import { BaseRequest } from '../../common/dto/requests';

import { UserSettingService } from './user-setting.service';
import {
  UserSettingConfigNotFoundError,
  UserSettingUserNotFoundError,
} from './user-setting.error';

import {
  UserSettingReadQueryDTO,
  UserSettingUpdateOneBodyDTO,
} from './dto/request.dto';
import {
  UserSettingReadOneResponseDTO,
  UserSettingUpdateOneResponseDTO,
} from './dto/response.dto';
import { GrantPublic } from '../../common/auth/grant.decorator';
import { callerOf } from '../../common/permission/caller';

// A singleton per-user resource (one row, lazily created), so there is no
// collection: GET reads the caller's settings and PATCH updates them. No
// POST/DELETE - a user always conceptually has settings.
@ApiTags('User Setting')
@UseGuards(AuthorizationGuard)
@GrantPublic(
  "Your own settings need no grant; someone else's are checked by the service's recipe",
)
@Controller({
  version: '1',
  path: 'user-setting',
})
export class UserSettingController {
  constructor(private readonly userSettingService: UserSettingService) {}

  @Get()
  @ApiOkResponse({ type: UserSettingReadOneResponseDTO })
  async read(
    @Req() req: BaseRequest,
    @Query() query: UserSettingReadQueryDTO,
  ): Promise<UserSettingReadOneResponseDTO> {
    try {
      const result = await this.userSettingService.read(
        callerOf(req),
        query.userId,
      );
      return new UserSettingReadOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof UserSettingUserNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  @Patch()
  @ApiBody({ type: UserSettingUpdateOneBodyDTO })
  @ApiOkResponse({ type: UserSettingUpdateOneResponseDTO })
  async updateOne(
    @Req() req: BaseRequest,
    @Body() body: UserSettingUpdateOneBodyDTO,
  ): Promise<UserSettingUpdateOneResponseDTO> {
    try {
      const result = await this.userSettingService.updateOne({
        caller: callerOf(req),
        userId: body.userId,
        defaultSearchEmbeddingConfigId: body.defaultSearchEmbeddingConfigId,
        defaultRagConfigId: body.defaultRagConfigId,
        defaultAgentConfigId: body.defaultAgentConfigId,
        defaultRerankConfigId: body.defaultRerankConfigId,
        defaultCitationConfigId: body.defaultCitationConfigId,
      });

      return new UserSettingUpdateOneResponseDTO({ result });
    } catch (error) {
      if (
        error instanceof UserSettingConfigNotFoundError ||
        error instanceof UserSettingUserNotFoundError
      ) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }
}
