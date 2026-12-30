import {
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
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
  ApiCreatedResponse,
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

import { UserService } from './user.service';

import {
  UserAlreadyExistsError,
  UserNotFoundError,
  UserOwnsOrganizationError,
  UserSignUpClosedError,
} from './user.error';
import { UserSessionService } from '../user-session/user-session.service';

import {
  UserReadManyQueryDTO,
  UserSignUpBodyDTO,
  UserUpdateOneBodyDTO,
} from './dto/request.dto';

import {
  UserReadManyResponseDTO,
  UserReadOneResponseDTO,
  UserReadOneMeResponseDTO,
  UserReadSignUpStatusResponseDTO,
  UserSignUpResponseDTO,
  UserUpdateOneResponseDTO,
} from './dto/response.dto';
import { callerOf, permissionsOf } from '../../common/permission/caller';
import { OptionalOrganization } from '../../common/organization/organization-scope';

@ApiTags('User')
// Signing up and your own account (me) need no grant
@HasGrantResource('user', {
  exclude: ['readSignUpStatus', 'signUp', 'readOneMe'],
})
@Controller({
  version: '1',
  path: 'user',
})
export class UserController {
  constructor(
    private readonly userService: UserService,
    private readonly userSessionService: UserSessionService,
  ) {}

  // For the login and sign-up pages, before anyone is logged in
  @Get('sign-up-status')
  @ApiOkResponse({ type: UserReadSignUpStatusResponseDTO })
  async readSignUpStatus(): Promise<UserReadSignUpStatusResponseDTO> {
    const result = await this.userService.readSignUpStatus();

    return new UserReadSignUpStatusResponseDTO({ result });
  }

  // The one way to sign up (Trello BKWs6MvD): an account and the
  // organization it owns. Open on first run; after that only with
  // ALLOW_SIGNUP, since everyone else joins by invitation. There is no
  // creating an account for someone else.
  @Post('sign-up')
  @ApiBody({ type: UserSignUpBodyDTO })
  @ApiCreatedResponse({ type: UserSignUpResponseDTO })
  async signUp(
    @Req() req: BaseRequest,
    @Body() body: UserSignUpBodyDTO,
  ): Promise<UserSignUpResponseDTO> {
    try {
      const result = await this.userService.signUp({
        name: body.name ?? '',
        email: body.email,
        password: body.password,
        organizationName: body.organizationName,
      });

      // Logged in straight away, the same way POST /v1/user-session does it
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
      req.session.userId = session.userId;

      return new UserSignUpResponseDTO({ result });
    } catch (error) {
      if (error instanceof UserSignUpClosedError) {
        throw new ForbiddenException({
          message: error.message,
          code: 'SIGN_UP_CLOSED',
        });
      }
      if (error instanceof UserAlreadyExistsError) {
        throw new ConflictException({
          message: 'This email already has an account. Log in instead.',
          code: 'USER_ALREADY_EXISTS',
        });
      }
      throw error;
    }
  }

  @Get()
  @UseGuards(AuthorizationGuard)
  @ApiOkResponse({ type: UserReadManyResponseDTO })
  @HasGrantAction('read')
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: UserReadManyQueryDTO,
  ): Promise<UserReadManyResponseDTO> {
    const { total, results } = await this.userService.readMany({
      caller: callerOf(req),
      ...query,
    });

    return new UserReadManyResponseDTO({
      query: query,
      pagination: { total },
      results: results,
    });
  }

  @Get('me')
  @UseGuards(AuthorizationGuard)
  // Your permissions in the organization asked for, or everywhere when the
  // frontend doesn't know your organizations yet (Trello ejNdM3Ei)
  @OptionalOrganization()
  @ApiOkResponse({ type: UserReadOneMeResponseDTO })
  async readOneMe(@Req() req: BaseRequest): Promise<UserReadOneMeResponseDTO> {
    try {
      const result = await this.userService.readOneMe({
        caller: callerOf(req),
      });

      // What the caller can do, in any organization, so the app can hide
      // what they can't use (Trello pdbQfza6). Only a convenience: every
      // request is still checked.
      const caller = callerOf(req);
      const permissions = caller.kind === 'user' ? permissionsOf(caller) : [];

      return new UserReadOneMeResponseDTO({
        result,
        permissions,
      });
    } catch (error) {
      if (error instanceof UserNotFoundError) {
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
    description: 'User unique identifier',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiOkResponse({ type: UserReadOneResponseDTO })
  @HasGrantAction('read')
  async readOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
  ): Promise<UserReadOneResponseDTO> {
    try {
      const result = await this.userService.readOne({
        caller: callerOf(req),
        id,
      });

      return new UserReadOneResponseDTO({
        result,
      });
    } catch (error) {
      if (error instanceof UserNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  @Patch(':id')
  @UseGuards(AuthorizationGuard)
  @ApiParam({
    name: 'id',
    type: String,
    description: 'User unique identifier',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiBody({ type: UserUpdateOneBodyDTO })
  @ApiOkResponse({ type: UserUpdateOneResponseDTO })
  @HasGrantAction('update')
  async updateOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
    @Body() body: UserUpdateOneBodyDTO,
  ): Promise<UserUpdateOneResponseDTO> {
    // You can only update your own account until an admin role exists (V2
    // permissions) - previously any user could rename any other (Trello
    // eS1nINEN).
    if (req.user?.id !== id) {
      throw new ForbiddenException('You can only update your own account');
    }
    try {
      const result = await this.userService.updateOne({
        caller: callerOf(req),
        id,
        name: body.name,
      });

      return new UserUpdateOneResponseDTO({
        result,
      });
    } catch (error) {
      if (error instanceof UserNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  @Delete(':id')
  @UseGuards(AuthorizationGuard)
  @ApiParam({
    name: 'id',
    type: String,
    description: 'User unique identifier',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @HttpCode(HttpStatus.NO_CONTENT)
  @HasGrantAction('delete')
  async deleteOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
  ): Promise<void> {
    // You can only delete your own account. Deleting other users needs an
    // admin role, which doesn't exist until the V2 permissions work - until
    // then any user could delete any other (Trello 5QC2s7Lu).
    if (req.user?.id !== id) {
      throw new ForbiddenException('You can only delete your own account');
    }
    try {
      await this.userService.deleteOne({
        caller: callerOf(req),
        id,
      });
    } catch (error) {
      if (error instanceof UserNotFoundError) {
        throw new NotFoundException(error.message);
      }
      if (error instanceof UserOwnsOrganizationError) {
        throw new ConflictException({
          message: error.message,
          code: 'ORGANIZATION_OWNER',
        });
      }
      throw error;
    }
  }
}
