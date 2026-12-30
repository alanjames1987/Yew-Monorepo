import {
  Body,
  ConflictException,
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
  UseGuards,
} from '@nestjs/common';

import {
  ApiBody,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { isUUID } from 'class-validator';

import { AuthorizationGuard } from '../../common/auth/authorization.guard';
import {
  HasGrantAction,
  HasGrantResource,
} from '../../common/auth/grant.decorator';
import { BaseRequest } from '../../common/dto/requests';
import { activeOrganizationId, callerOf } from '../../common/permission/caller';

import { UserAlreadyExistsError } from '../user/user.error';
import { UserSessionService } from '../user-session/user-session.service';

import { InvitationService } from './invitation.service';
import {
  InvitationNotFoundError,
  InvitationTeamNotFoundError,
  InvitationUserAlreadyExistsError,
} from './invitation.error';

import {
  InvitationAcceptOneBodyDTO,
  InvitationCreateOneBodyDTO,
  InvitationReadManyQueryDTO,
} from './dto/request.dto';

import {
  InvitationAcceptOneResponseDTO,
  InvitationCreateOneResponseDTO,
  InvitationReadManyResponseDTO,
  InvitationReadOneForSignUpResponseDTO,
  InvitationReadOneResponseDTO,
} from './dto/response.dto';

// Invitations to sign up. Creating one gives a link; the
// invitee opens it, signs up and joins the invitation's organization and
// team. Yew sends no email. The sign-up routes need no login: the link's
// unguessable id is the credential.
@ApiTags('Invitation')
@HasGrantResource('invitation', {
  exclude: ['readOneForSignUp', 'acceptOne'],
})
@Controller({
  version: '1',
  path: 'invitation',
})
export class InvitationController {
  constructor(
    private readonly invitationService: InvitationService,
    private readonly userSessionService: UserSessionService,
  ) {}

  // Anything that isn't a UUID can't be an invitation
  private assertId(id: string): void {
    if (!isUUID(id)) {
      throw new NotFoundException(`Invitation with id '${id}' not found`);
    }
  }

  @Post()
  @UseGuards(AuthorizationGuard)
  @ApiBody({ type: InvitationCreateOneBodyDTO })
  @ApiCreatedResponse({ type: InvitationCreateOneResponseDTO })
  @HasGrantAction('create')
  async createOne(
    @Req() req: BaseRequest,
    @Body() body: InvitationCreateOneBodyDTO,
  ): Promise<InvitationCreateOneResponseDTO> {
    try {
      const result = await this.invitationService.createOne({
        caller: callerOf(req),
        email: body.email,
        organizationId: activeOrganizationId(callerOf(req)),
        teamId: body.teamId,
      });

      return new InvitationCreateOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof InvitationUserAlreadyExistsError) {
        throw new ConflictException({
          message: error.message,
          code: 'USER_ALREADY_EXISTS',
        });
      }
      if (error instanceof InvitationTeamNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  @Get()
  @UseGuards(AuthorizationGuard)
  @ApiOkResponse({ type: InvitationReadManyResponseDTO })
  @HasGrantAction('read')
  async readMany(
    @Req() req: BaseRequest,
    @Query() query: InvitationReadManyQueryDTO,
  ): Promise<InvitationReadManyResponseDTO> {
    const { total, results } = await this.invitationService.readMany({
      caller: callerOf(req),
      ...query,
    });

    return new InvitationReadManyResponseDTO({
      query,
      pagination: { total },
      results,
    });
  }

  // For the invite page, before anyone is signed in
  @Get(':id/sign-up')
  @ApiOkResponse({ type: InvitationReadOneForSignUpResponseDTO })
  async readOneForSignUp(
    @Param('id') id: string,
  ): Promise<InvitationReadOneForSignUpResponseDTO> {
    this.assertId(id);
    try {
      const result = await this.invitationService.readOneForSignUp(id);
      return new InvitationReadOneForSignUpResponseDTO({ result });
    } catch (error) {
      if (error instanceof InvitationNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  // Signs up from the link and signs the new account in
  @Post(':id/sign-up')
  @ApiBody({ type: InvitationAcceptOneBodyDTO })
  @ApiCreatedResponse({ type: InvitationAcceptOneResponseDTO })
  async acceptOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
    @Body() body: InvitationAcceptOneBodyDTO,
  ): Promise<InvitationAcceptOneResponseDTO> {
    this.assertId(id);
    try {
      const result = await this.invitationService.acceptOne({
        id,
        name: body.name,
        password: body.password,
      });

      // Logged in straight away, the same way POST /v1/user-session does it
      const expiresAt = new Date();
      expiresAt.setDate(expiresAt.getDate() + 7);
      const session = await this.userSessionService.createOne({
        email: result.email,
        password: body.password,
        sessionId: req.session.id,
        ipAddress: req.ip || req.connection.remoteAddress,
        userAgent: req.get('user-agent'),
        expiresAt,
      });
      req.session.userId = session.userId;

      return new InvitationAcceptOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof InvitationNotFoundError) {
        throw new NotFoundException(error.message);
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

  @Get(':id')
  @UseGuards(AuthorizationGuard)
  @ApiOkResponse({ type: InvitationReadOneResponseDTO })
  @HasGrantAction('read')
  async readOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
  ): Promise<InvitationReadOneResponseDTO> {
    this.assertId(id);
    try {
      const result = await this.invitationService.readOne(callerOf(req), id);
      return new InvitationReadOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof InvitationNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  // Revokes it: the link stops working
  @Delete(':id')
  @UseGuards(AuthorizationGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @HasGrantAction('delete')
  async deleteOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
  ): Promise<void> {
    this.assertId(id);
    try {
      await this.invitationService.deleteOne(callerOf(req), id);
    } catch (error) {
      if (error instanceof InvitationNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }
}
