import {
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  GoneException,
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
import { AnyOrganization } from '../../common/organization/organization-scope';

import { UserAlreadyExistsError } from '../user/user.error';
import { UserSessionService } from '../user-session/user-session.service';

import { InvitationService } from './invitation.service';
import {
  InvitationAlreadyMemberError,
  InvitationEmailMismatchError,
  InvitationExpiredError,
  InvitationNotFoundError,
  InvitationTeamNotFoundError,
} from './invitation.error';

import {
  InvitationCreateOneBodyDTO,
  InvitationSignUpOneBodyDTO,
  InvitationReadManyQueryDTO,
} from './dto/request.dto';

import {
  InvitationAcceptOneResponseDTO,
  InvitationCreateOneResponseDTO,
  InvitationReadManyResponseDTO,
  InvitationReadOneForSignUpResponseDTO,
  InvitationReadOneResponseDTO,
  InvitationSignUpOneResponseDTO,
} from './dto/response.dto';

// Invitations: the only way into an organization (Trello BKWs6MvD).
// Creating one gives a link that works for a week. The invitee opens it,
// signs up if they have no account (getting an organization of their own) or
// logs in, and accepts; nobody joins without saying yes. Canknowpy sends no
// email yet. Reading the link and signing up from it need no login: the
// unguessable id is the credential. Accepting and declining also need the
// login of the invited email.
@ApiTags('Invitation')
@HasGrantResource('invitation', {
  exclude: ['readOneForSignUp', 'signUpOne', 'acceptOne', 'declineOne'],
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
      if (error instanceof InvitationAlreadyMemberError) {
        throw new ConflictException({
          message: error.message,
          code: 'ALREADY_MEMBER',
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

  // For the invite page, before anyone is logged in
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
      throw this.answerError(error);
    }
  }

  // Signs up from the link (an account with the invited email, and its own
  // organization) and logs the new account in. Joining is the next step.
  @Post(':id/sign-up')
  @ApiBody({ type: InvitationSignUpOneBodyDTO })
  @ApiCreatedResponse({ type: InvitationSignUpOneResponseDTO })
  async signUpOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
    @Body() body: InvitationSignUpOneBodyDTO,
  ): Promise<InvitationSignUpOneResponseDTO> {
    this.assertId(id);
    try {
      const result = await this.invitationService.signUpOne({
        id,
        name: body.name,
        password: body.password,
        organizationName: body.organizationName,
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

      return new InvitationSignUpOneResponseDTO({ result });
    } catch (error) {
      if (error instanceof UserAlreadyExistsError) {
        throw new ConflictException({
          message: 'This email already has an account. Log in instead.',
          code: 'USER_ALREADY_EXISTS',
        });
      }
      throw this.answerError(error);
    }
  }

  // The invitee says yes and joins. Runs in no organization: you aren't in
  // this one yet.
  @Post(':id/accept')
  @UseGuards(AuthorizationGuard)
  @AnyOrganization()
  @ApiCreatedResponse({ type: InvitationAcceptOneResponseDTO })
  async acceptOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
  ): Promise<InvitationAcceptOneResponseDTO> {
    this.assertId(id);
    try {
      const result = await this.invitationService.acceptOne({
        id,
        userId: req.user.id,
      });
      return new InvitationAcceptOneResponseDTO({ result });
    } catch (error) {
      throw this.answerError(error);
    }
  }

  // The invitee says no: the link stops working
  @Post(':id/decline')
  @UseGuards(AuthorizationGuard)
  @AnyOrganization()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  async declineOne(
    @Req() req: BaseRequest,
    @Param('id') id: string,
  ): Promise<void> {
    this.assertId(id);
    try {
      await this.invitationService.declineOne({ id, userId: req.user.id });
    } catch (error) {
      throw this.answerError(error);
    }
  }

  // The errors the invitee's routes share, as responses
  private answerError(error: unknown): unknown {
    if (error instanceof InvitationNotFoundError) {
      return new NotFoundException(error.message);
    }
    if (error instanceof InvitationExpiredError) {
      return new GoneException({
        message: error.message,
        code: 'INVITATION_EXPIRED',
      });
    }
    if (error instanceof InvitationEmailMismatchError) {
      return new ForbiddenException({
        message: error.message,
        code: 'INVITATION_EMAIL_MISMATCH',
      });
    }
    if (error instanceof InvitationAlreadyMemberError) {
      return new ConflictException({
        message: "You're already in this organization.",
        code: 'ALREADY_MEMBER',
      });
    }
    return error;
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
