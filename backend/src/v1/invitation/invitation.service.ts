import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository, SelectQueryBuilder } from 'typeorm';

import {
  BaseReadManyInput,
  applyBaseReadManyFilters,
} from '../../common/service/input';

import {
  CustomLoggerService,
  LogContext,
} from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import {
  Caller,
  actingUserId,
  systemCaller,
} from '../../common/permission/caller';
import { assertWrite, secure } from '../../common/permission/secure';

import { TeamEntity } from '../team/entities/team.entity';
import { UserEntity } from '../user/entities/user.entity';
import { UserService } from '../user/user.service';
import { OrganizationUserService } from '../organization-user/organization-user.service';
import { OrganizationUserEntity } from '../organization-user/entities/organization-user.entity';
import { organizationUserRecipe } from '../organization-user/organization-user.permission';
import { TeamUserService } from '../team-user/team-user.service';
import { teamUserRecipe } from '../team-user/team-user.permission';

import { InvitationEntity } from './entities/invitation.entity';
import {
  InvitationAlreadyMemberError,
  InvitationEmailMismatchError,
  InvitationExpiredError,
  InvitationNotFoundError,
  InvitationTeamNotFoundError,
} from './invitation.error';
import { invitationLogs } from './invitation.log';
import { invitationRecipe } from './invitation.permission';

// Domain types

export interface Invitation {
  id: string;
  email: string;
  organizationId: string;
  organizationName: string;
  teamId: string;
  teamName: string;
  createdByUserId: string;
  createdByName: string;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

// Only what the invite page needs, for someone who may not be logged in
export interface InvitationForSignUp {
  id: string;
  email: string;
  organizationName: string;
  teamName: string;
  createdByName: string;
  expiresAt: Date;
  // Whether to show "log in to accept" or the sign-up form
  hasAccount: boolean;
}

export interface InvitationCreateOneInput {
  caller: Caller;
  email: string;
  organizationId: string;
  teamId: string;
}

export interface InvitationReadManyInput extends BaseReadManyInput {
  caller: Caller;
  organizationId?: string;
}

export interface InvitationSignUpOneInput {
  id: string;
  name?: string;
  password: string;
  // Of the organization the new account owns
  organizationName?: string;
}

// The logged-in account saying yes (or no)
export interface InvitationAnswerInput {
  id: string;
  userId: string;
}

// How long a link works
const INVITATION_LIFETIME_DAYS = 7;
// What an organization made while signing up from a link is called, unless
// they name it
const DEFAULT_OWN_ORGANIZATION_NAME = 'Personal';

// The invitation is the permission: whoever created it could add people to
// this organization and team
const ACCEPTING_AN_INVITATION = systemCaller('accepting an invitation');

@Injectable()
export class InvitationService {
  constructor(
    @InjectRepository(InvitationEntity)
    private readonly invitationRepository: Repository<InvitationEntity>,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
    private readonly userService: UserService,
    private readonly organizationUserService: OrganizationUserService,
    private readonly teamUserService: TeamUserService,
  ) {}

  private toInvitation(entity: InvitationEntity): Invitation {
    return {
      id: entity.id,
      email: entity.email,
      organizationId: entity.organizationId,
      organizationName: entity.organization?.name ?? '',
      teamId: entity.teamId,
      teamName: entity.team?.name ?? '',
      createdByUserId: entity.createdByUserId,
      createdByName: entity.createdByUser?.name ?? '',
      expiresAt: entity.expiresAt,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }

  private logContext(method: string): LogContext {
    return {
      module: 'InvitationService',
      method,
      ...this.contextService.getLoggingContext(),
    };
  }

  // With the names the pages show
  private query(): SelectQueryBuilder<InvitationEntity> {
    return this.invitationRepository
      .createQueryBuilder('invitation')
      .leftJoinAndSelect('invitation.organization', 'organization')
      .leftJoinAndSelect('invitation.team', 'team')
      .leftJoinAndSelect('invitation.createdByUser', 'createdByUser');
  }

  async createOne(values: InvitationCreateOneInput): Promise<Invitation> {
    const createdByUserId = actingUserId(values.caller);
    const { organizationId, teamId } = values;
    const manager = this.invitationRepository.manager;

    await assertWrite(manager, invitationRecipe, 'createOne', values.caller, {
      organizationId,
      createdByUserId,
    });
    // Only where the caller could add the person themselves
    await assertWrite(
      manager,
      organizationUserRecipe,
      'createOne',
      values.caller,
      { organizationId },
    );
    await assertWrite(manager, teamUserRecipe, 'createOne', values.caller, {
      organizationId,
    });

    const teamExists = await manager
      .getRepository(TeamEntity)
      .exists({ where: { id: teamId, organizationId } });
    if (!teamExists) {
      throw new InvitationTeamNotFoundError(teamId);
    }

    // Someone with an account can be invited too, and joins only once they
    // accept (Trello BKWs6MvD). Someone already in the organization can't.
    // Read-only: memberships are OrganizationUserService's.
    const isMember = await manager
      .getRepository(OrganizationUserEntity)
      .createQueryBuilder('organizationUser')
      .innerJoin(UserEntity, 'user', 'user.id = organizationUser.userId')
      .where('organizationUser.organizationId = :organizationId', {
        organizationId,
      })
      .andWhere('user.email = :email', { email: values.email })
      .getExists();
    if (isMember) {
      throw new InvitationAlreadyMemberError(values.email);
    }

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + INVITATION_LIFETIME_DAYS);

    const saved = await this.invitationRepository.save(
      this.invitationRepository.create({
        email: values.email,
        organizationId,
        teamId,
        createdByUserId,
        expiresAt,
      }),
    );

    this.logger.logWithContext(
      invitationLogs.createOneComplete.replace({
        id: saved.id,
        organizationId,
      }),
      this.logContext('createOne'),
    );

    return this.toInvitation(
      (await this.query()
        .where('invitation.id = :id', { id: saved.id })
        .getOne()) as InvitationEntity,
    );
  }

  async readMany(
    values: InvitationReadManyInput,
  ): Promise<{ total: number; results: Invitation[] }> {
    const qb = this.query();
    // Only rows this caller's grants reach
    secure(qb, invitationRecipe, 'readMany', values.caller);
    applyBaseReadManyFilters(qb, values);

    if (values.organizationId) {
      qb.andWhere('invitation.organizationId = :organizationId', {
        organizationId: values.organizationId,
      });
    }

    qb.orderBy('invitation.createdAt', 'DESC');
    qb.addOrderBy('invitation.id', 'ASC');
    qb.skip(values.skip ?? 0);
    qb.take(values.limit ?? 10);

    const [entities, total] = await qb.getManyAndCount();

    this.logger.logWithContext(
      invitationLogs.readManyComplete.replace({ total }),
      this.logContext('readMany'),
    );

    return {
      total,
      results: entities.map((entity) => this.toInvitation(entity)),
    };
  }

  async readOne(caller: Caller, id: string): Promise<Invitation> {
    return this.toInvitation(await this.findOne(caller, id, 'readOne'));
  }

  // Revoking: the link stops working
  async deleteOne(caller: Caller, id: string): Promise<void> {
    await this.findOne(caller, id, 'deleteOne');
    await this.invitationRepository.delete({ id });

    this.logger.logWithContext(
      invitationLogs.deleteOneComplete.replace({ id }),
      this.logContext('deleteOne'),
    );
  }

  async readOneForSignUp(id: string): Promise<InvitationForSignUp> {
    const entity = await this.query()
      .where('invitation.id = :id', { id })
      .getOne();

    if (!entity) {
      throw new InvitationNotFoundError(id);
    }
    this.assertNotExpired(entity);

    // Read-only: accounts are UserService's
    const hasAccount = await this.invitationRepository.manager
      .getRepository(UserEntity)
      .exists({ where: { email: entity.email } });

    return {
      id: entity.id,
      email: entity.email,
      organizationName: entity.organization.name,
      teamName: entity.team.name,
      createdByName: entity.createdByUser?.name ?? '',
      expiresAt: entity.expiresAt,
      hasAccount,
    };
  }

  /**
   * Someone without an account signs up from the link: an account with the
   * invited email and an organization of their own (Trello BKWs6MvD). They
   * aren't in the inviting organization until they accept, so the link stays
   * valid.
   * @throws {UserAlreadyExistsError} When the email already has an account
   */
  async signUpOne(
    values: InvitationSignUpOneInput,
  ): Promise<{ userId: string; email: string; organizationId: string }> {
    const result = await this.invitationRepository.manager.transaction(
      async (manager) => {
        // Locked, so the same link can't make two accounts
        const invitation = await this.lockOne(values.id, manager);

        const { user, organization } =
          await this.userService.createOneForInvitation(
            {
              email: invitation.email,
              name: values.name ?? '',
              password: values.password,
              organizationName:
                values.organizationName?.trim() ||
                DEFAULT_OWN_ORGANIZATION_NAME,
            },
            manager,
          );

        return {
          userId: user.id,
          email: user.email,
          organizationId: organization.id,
        };
      },
    );

    this.logger.logWithContext(
      invitationLogs.signUpOneComplete.replace({
        id: values.id,
        userId: result.userId,
        organizationId: result.organizationId,
      }),
      this.logContext('signUpOne'),
    );

    return result;
  }

  /**
   * The invitee says yes: they join the organization (and so its Main team)
   * and the invitation's team, and the link is used up. Only the account with
   * the invited email can.
   * @throws {InvitationEmailMismatchError} When it's someone else's account
   * @throws {InvitationAlreadyMemberError} When they're already in it
   */
  async acceptOne(
    values: InvitationAnswerInput,
  ): Promise<{ organizationId: string; teamId: string }> {
    const result = await this.invitationRepository.manager.transaction(
      async (manager) => {
        const invitation = await this.lockOne(values.id, manager);
        await this.assertInvitee(invitation, values.userId, manager);

        const isMember = await manager
          .getRepository(OrganizationUserEntity)
          .exists({
            where: {
              organizationId: invitation.organizationId,
              userId: values.userId,
            },
          });
        if (isMember) {
          throw new InvitationAlreadyMemberError(invitation.email);
        }

        await this.organizationUserService.createOne(
          {
            caller: ACCEPTING_AN_INVITATION,
            organizationId: invitation.organizationId,
            userId: values.userId,
          },
          manager,
        );

        // Joining the organization already put them on its Main team
        const team = await manager
          .getRepository(TeamEntity)
          .findOne({ where: { id: invitation.teamId } });
        if (team && !team.isDefault) {
          await this.teamUserService.createOne(
            {
              caller: ACCEPTING_AN_INVITATION,
              teamId: invitation.teamId,
              userId: values.userId,
            },
            manager,
          );
        }

        await manager
          .getRepository(InvitationEntity)
          .delete({ id: invitation.id });

        return {
          organizationId: invitation.organizationId,
          teamId: invitation.teamId,
        };
      },
    );

    this.logger.logWithContext(
      invitationLogs.acceptOneComplete.replace({
        id: values.id,
        userId: values.userId,
      }),
      this.logContext('acceptOne'),
    );

    return result;
  }

  /**
   * The invitee says no: the link stops working. An expired one can still
   * be declined.
   * @throws {InvitationEmailMismatchError} When it's someone else's account
   */
  async declineOne(values: InvitationAnswerInput): Promise<void> {
    await this.invitationRepository.manager.transaction(async (manager) => {
      const invitation = await this.lockOne(values.id, manager, {
        allowExpired: true,
      });
      await this.assertInvitee(invitation, values.userId, manager);
      await manager
        .getRepository(InvitationEntity)
        .delete({ id: invitation.id });
    });

    this.logger.logWithContext(
      invitationLogs.declineOneComplete.replace({
        id: values.id,
        userId: values.userId,
      }),
      this.logContext('declineOne'),
    );
  }

  // The invitation, locked for the rest of the transaction
  private async lockOne(
    id: string,
    manager: EntityManager,
    { allowExpired = false } = {},
  ): Promise<InvitationEntity> {
    const invitation = await manager
      .getRepository(InvitationEntity)
      .createQueryBuilder('invitation')
      .setLock('pessimistic_write')
      .where('invitation.id = :id', { id })
      .getOne();

    if (!invitation) {
      throw new InvitationNotFoundError(id);
    }
    if (!allowExpired) {
      this.assertNotExpired(invitation);
    }
    return invitation;
  }

  private assertNotExpired(invitation: InvitationEntity): void {
    if (invitation.expiresAt.getTime() <= Date.now()) {
      throw new InvitationExpiredError(invitation.id);
    }
  }

  // Emails are stored lowercased, on accounts and invitations alike
  private async assertInvitee(
    invitation: InvitationEntity,
    userId: string,
    manager: EntityManager,
  ): Promise<void> {
    // Read-only: accounts are UserService's
    const user = await manager
      .getRepository(UserEntity)
      .findOne({ where: { id: userId } });
    if (!user || user.email !== invitation.email) {
      throw new InvitationEmailMismatchError();
    }
  }

  // Finds a row only if this caller's grants reach it with this method, so
  // anyone else's is "not found"
  private async findOne(
    caller: Caller,
    id: string,
    method: 'readOne' | 'deleteOne',
  ): Promise<InvitationEntity> {
    const entity = await secure(
      this.query().where('invitation.id = :id', { id }),
      invitationRecipe,
      method,
      caller,
    ).getOne();

    if (!entity) {
      this.logger.errorWithContext(
        invitationLogs.notFoundError.replace({ id }),
        '',
        this.logContext('findOne'),
      );
      throw new InvitationNotFoundError(id);
    }

    return entity;
  }
}
