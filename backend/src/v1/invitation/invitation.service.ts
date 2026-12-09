import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, SelectQueryBuilder } from 'typeorm';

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
import { organizationUserRecipe } from '../organization-user/organization-user.permission';
import { TeamUserService } from '../team-user/team-user.service';
import { teamUserRecipe } from '../team-user/team-user.permission';

import { InvitationEntity } from './entities/invitation.entity';
import {
  InvitationNotFoundError,
  InvitationTeamNotFoundError,
  InvitationUserAlreadyExistsError,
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
  createdAt: Date;
  updatedAt: Date;
}

// Only what the invite page needs, for someone who isn't signed in
export interface InvitationForSignUp {
  id: string;
  email: string;
  organizationName: string;
  teamName: string;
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

export interface InvitationAcceptOneInput {
  id: string;
  name?: string;
  password: string;
}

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

    // Read-only: accounts are UserService's
    const hasAccount = await manager
      .getRepository(UserEntity)
      .exists({ where: { email: values.email } });
    if (hasAccount) {
      throw new InvitationUserAlreadyExistsError(values.email);
    }

    const saved = await this.invitationRepository.save(
      this.invitationRepository.create({
        email: values.email,
        organizationId,
        teamId,
        createdByUserId,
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

    return {
      id: entity.id,
      email: entity.email,
      organizationName: entity.organization.name,
      teamName: entity.team.name,
    };
  }

  // Creates the invitee's account, puts them in the organization (and so its
  // Main team) and on the team, and uses the invitation up, all at once
  async acceptOne(
    values: InvitationAcceptOneInput,
  ): Promise<{ userId: string; email: string }> {
    const result = await this.invitationRepository.manager.transaction(
      async (manager) => {
        // Locked, so the same link can't make two accounts
        const invitation = await manager
          .getRepository(InvitationEntity)
          .createQueryBuilder('invitation')
          .setLock('pessimistic_write')
          .where('invitation.id = :id', { id: values.id })
          .getOne();

        if (!invitation) {
          throw new InvitationNotFoundError(values.id);
        }

        const user = await this.userService.createOneForInvitation(
          {
            email: invitation.email,
            name: values.name ?? '',
            password: values.password,
          },
          manager,
        );

        await this.organizationUserService.createOne(
          {
            caller: ACCEPTING_AN_INVITATION,
            organizationId: invitation.organizationId,
            userId: user.id,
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
              userId: user.id,
            },
            manager,
          );
        }

        await manager.getRepository(InvitationEntity).delete({
          id: invitation.id,
        });

        return { userId: user.id, email: user.email };
      },
    );

    this.logger.logWithContext(
      invitationLogs.acceptOneComplete.replace({
        id: values.id,
        userId: result.userId,
      }),
      this.logContext('acceptOne'),
    );

    return result;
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
