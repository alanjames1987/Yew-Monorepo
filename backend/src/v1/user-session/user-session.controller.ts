import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';

import {
  ApiBody,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';

import { AuthorizationGuard } from '../../common/auth/authorization.guard';
import {
  HasGrantAction,
  HasGrantResource,
} from '../../common/auth/grant.decorator';
import { BaseRequest } from '../../common/dto/requests';

import { UserSessionService } from './user-session.service';
import {
  InvalidCredentialsError,
  SessionNotFoundError,
} from './user-session.error';

import {
  UserSessionCreateOneBodyDTO,
  UserSessionReadManyQueryDTO,
} from './dto/request.dto';

import {
  UserSessionReadOneResponseDTO,
  UserSessionReadManyResponseDTO,
  UserSessionCreateOneResponseDTO,
  UserSessionDeleteResponseDTO,
} from './dto/response.dto';
import { callerOf, systemCaller } from '../../common/permission/caller';
import { AnyOrganization } from '../../common/organization/organization-scope';

// Reading or ending the session the request came in on
const CURRENT_SESSION = systemCaller(
  "the session the request's own cookie belongs to",
);

@ApiTags('User Session')
// Logging in, and reading or ending your own session (me), need no grant
@HasGrantResource('userSession', {
  exclude: ['createOne', 'readCurrent', 'deleteCurrent'],
})
@Controller({
  version: '1',
  path: 'user-session',
})
export class UserSessionController {
  constructor(private readonly userSessionService: UserSessionService) {}

  @Post()
  @ApiBody({ type: UserSessionCreateOneBodyDTO })
  @ApiCreatedResponse({ type: UserSessionCreateOneResponseDTO })
  async createOne(
    @Req() req: BaseRequest,
    @Body() body: UserSessionCreateOneBodyDTO,
  ): Promise<UserSessionCreateOneResponseDTO> {
    try {
      const expiresAt = new Date();
      expiresAt.setDate(expiresAt.getDate() + 7);

      const session = await this.userSessionService.createOne({
        email: body.email,
        password: body.password,
        sessionId: req.session.id,
        ipAddress: req.ip || req.connection.remoteAddress,
        userAgent: req.get('user-agent'),
        expiresAt,
      });

      // Log the express-session in (stored in the session table)
      req.session.userId = session.userId;

      return new UserSessionCreateOneResponseDTO({
        result: session,
      });
    } catch (error) {
      if (error instanceof InvalidCredentialsError) {
        throw new UnauthorizedException(error.message);
      }
      throw error;
    }
  }

  @Get()
  @UseGuards(AuthorizationGuard)
  @ApiOkResponse({ type: UserSessionReadManyResponseDTO })
  @HasGrantAction('read')
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: UserSessionReadManyQueryDTO,
  ): Promise<UserSessionReadManyResponseDTO> {
    const { total, results } = await this.userSessionService.readMany({
      caller: callerOf(req),
      ...query,
    });

    return new UserSessionReadManyResponseDTO({
      query,
      pagination: { total },
      results,
    });
  }

  @Get('me')
  @UseGuards(AuthorizationGuard)
  // Your own session, in whichever organization (Trello ejNdM3Ei)
  @AnyOrganization()
  @ApiOkResponse({ type: UserSessionReadOneResponseDTO })
  async readCurrent(
    @Req() req: BaseRequest,
  ): Promise<UserSessionReadOneResponseDTO> {
    try {
      // The cookie proves this session is yours, so no grant is needed
      const result = await this.userSessionService.readOne({
        caller: CURRENT_SESSION,
        sessionId: req.session.id,
      });

      return new UserSessionReadOneResponseDTO({
        result,
      });
    } catch (error) {
      if (error instanceof SessionNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  @Get(':id')
  @UseGuards(AuthorizationGuard)
  @ApiParam({
    name: 'id',
    type: String,
    description: 'Session ID (sessionId from user_session table)',
  })
  @ApiOkResponse({ type: UserSessionReadOneResponseDTO })
  @HasGrantAction('read')
  async readOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
  ): Promise<UserSessionReadOneResponseDTO> {
    try {
      const result = await this.userSessionService.readOne({
        caller: callerOf(req),
        sessionId: id,
      });

      return new UserSessionReadOneResponseDTO({
        result,
      });
    } catch (error) {
      if (error instanceof SessionNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  @Delete('me')
  @UseGuards(AuthorizationGuard)
  // Your own session, in whichever organization (Trello ejNdM3Ei)
  @AnyOrganization()
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: UserSessionDeleteResponseDTO })
  async deleteCurrent(
    @Req() req: BaseRequest,
  ): Promise<UserSessionDeleteResponseDTO> {
    // Logging out needs no grant: the cookie proves this session is yours
    await this.userSessionService.deleteOne({
      caller: CURRENT_SESSION,
      sessionId: req.session.id,
    });

    return new Promise((resolve, reject) => {
      req.session.destroy((err) => {
        if (err) {
          return reject(err);
        }

        resolve(
          new UserSessionDeleteResponseDTO({
            result: { success: true },
          }),
        );
      });
    });
  }

  @Delete(':id')
  @UseGuards(AuthorizationGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiParam({
    name: 'id',
    type: String,
    description: 'Session ID to delete',
  })
  @ApiNoContentResponse()
  @HasGrantAction('delete')
  async deleteOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
  ): Promise<void> {
    try {
      await this.userSessionService.deleteOne({
        caller: callerOf(req),
        sessionId: id,
      });
    } catch (error) {
      if (error instanceof SessionNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }
}
