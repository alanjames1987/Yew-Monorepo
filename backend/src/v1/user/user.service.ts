import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';

import {
  BaseReadManyInput,
  applyBaseReadManyFilters,
} from '../../common/service/input';

import { CustomLoggerService } from '../../common/logger/logger.service';
import { ContextService } from '../../common/context/context.service';

import { UserEntity } from './entities/user.entity';

import {
  UserAlreadyExistsError,
  UserFirstUserAlreadyCreatedError,
  UserNotFoundError,
  UserOwnsOrganizationError,
  UserTeamNotFoundError,
} from './user.error';
import { userLogs } from './user.log';

import { UserIntegrationService } from '../user-integration/user-integration.service';
import { OrganizationService } from '../organization/organization.service';
import { OrganizationUserService } from '../organization-user/organization-user.service';
import { TeamUserService } from '../team-user/team-user.service';
import { TeamEntity } from '../team/entities/team.entity';
import {
  systemCaller,
  Caller,
  callerLabel,
} from '../../common/permission/caller';
import {
  SecureRefusedError,
  assertWrite,
  secure,
} from '../../common/permission/secure';
import { userRecipe } from './user.permission';

// Domain Types

export interface User {
  id: string;
  name: string;
  email: string;
  createdAt: Date;
  updatedAt: Date;
}

// inputs

export interface UserAccountValues {
  name: string;
  email: string;
  password: string;
}

export interface UserCreateOneInput extends UserAccountValues {
  caller: Caller;
  organizationId: string;
  teamId: string;
}

export interface UserReadManyInput extends BaseReadManyInput {
  caller: Caller;
}

// Used by the system during auth and by the CLI (with a system caller) and
// by the controller. Either id or email must be provided.
export interface UserReadOneInput {
  caller: Caller;
  id?: string;
  email?: string;
}

export interface UserReadOneMeInput {
  caller: Caller;
}

export interface UserUpdateOneInput {
  caller: Caller;
  id: string;
  name?: string;
}

export interface UserDeleteOneInput {
  caller: Caller;
  id: string;
}

// user is optional because this is currently only used by the CLI
// the CLI can pass either an id or an email to update the password
export interface UserUpdatePasswordInput {
  user?: User;
  id?: string;
  email?: string;
  password: string;
}

// outputs

export interface UserReadManyOutput {
  total: number;
  results: User[];
}

export interface UserBootstrapStatus {
  deploymentMode: 'homelab' | 'cloud';
  canCreateFirstUser: boolean;
}

const USER_BOOTSTRAP_ADVISORY_LOCK_KEY = 424242;

// Service

@Injectable()
export class UserService {
  constructor(
    @InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,
    private readonly logger: CustomLoggerService,
    private readonly contextService: ContextService,
    private readonly userIntegrationService: UserIntegrationService,
    private readonly organizationService: OrganizationService,
    private readonly organizationUserService: OrganizationUserService,
    private readonly teamUserService: TeamUserService,
  ) {}

  /**
   * Convert UserEntity to User domain object
   * @param entity - The user entity from database
   * @returns Plain user object matching User interface
   */
  private toUser(entity: UserEntity): User {
    return {
      id: entity.id,
      name: entity.name,
      email: entity.email,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }

  /**
   * Create an account in the organization and team the caller chooses, like
   * an invitation does
   * @param values - Input parameters including email, password, organization and team
   * @returns The created user domain object
   * @throws {UserTeamNotFoundError} When the team isn't in that organization
   * @throws {UserAlreadyExistsError} When a user with the email already exists
   */
  async createOne(values: UserCreateOneInput): Promise<User> {
    const { organizationId, teamId } = values;

    // Needs user.createOne in the organization the account joins
    await assertWrite(
      this.userRepository.manager,
      userRecipe,
      'createOne',
      values.caller,
      { organizationId },
    );

    // Read-only: teams are TeamService's
    const team = await this.userRepository.manager
      .getRepository(TeamEntity)
      .findOne({ where: { id: teamId, organizationId } });
    if (!team) {
      throw new UserTeamNotFoundError(teamId);
    }

    return this.create(values, 'createOne', async (userId, manager) => {
      // Also puts them on its Main team. The caller's own grants are checked,
      // so an account can't land where they couldn't add someone themselves.
      await this.organizationUserService.createOne(
        { caller: values.caller, organizationId, userId },
        manager,
      );
      if (!team.isDefault) {
        await this.teamUserService.createOne(
          { caller: values.caller, teamId, userId },
          manager,
        );
      }
    });
  }

  /**
   * Create an account in the default organization. Only the user:create
   * command calls this, to let a server admin back in.
   * @throws {UserAlreadyExistsError} When a user with the email already exists
   */
  async createOneInDefault(values: UserAccountValues): Promise<User> {
    return this.create(values, 'createOneInDefault', (userId, manager) =>
      this.organizationService.addUserToDefault(userId, manager),
    );
  }

  // The account and its place in an organization are created together, so an
  // account never exists outside every organization
  private async create(
    values: UserAccountValues,
    method: string,
    join: (userId: string, manager: EntityManager) => Promise<void>,
  ): Promise<User> {
    const context = {
      module: 'UserService',
      method,
      ...this.contextService.getLoggingContext(),
      email: values.email,
    };

    this.logger.logWithContext(
      userLogs.createOneStarting.replace({ email: values.email }),
      context,
    );

    try {
      // Check if user already exists
      const existingUser = await this.userRepository.findOne({
        where: { email: values.email },
      });

      if (existingUser) {
        this.logger.errorWithContext(
          userLogs.createOneAlreadyExistsError.replace({
            email: values.email,
          }),
          '',
          context,
        );
        throw new UserAlreadyExistsError(values.email);
      }

      const user = this.userRepository.create({
        name: values.name || '',
        email: values.email,
        password: values.password,
      });

      const savedUser = await this.userRepository.manager.transaction(
        async (manager) => {
          const saved = await manager.getRepository(UserEntity).save(user);
          await join(saved.id, manager);
          return saved;
        },
      );

      this.logger.logWithContext(
        userLogs.createOneComplete.replace({
          id: savedUser.id,
          email: savedUser.email,
        }),
        { ...context, id: savedUser.id },
      );

      return this.toUser(savedUser);
    } catch (error) {
      if (
        !(error instanceof UserAlreadyExistsError) &&
        !(error instanceof SecureRefusedError)
      ) {
        this.logger.errorWithContext(
          userLogs.createOneUnexpectedError.replace({
            email: values.email,
            error: error instanceof Error ? error.message : String(error),
          }),
          error instanceof Error ? error.stack || '' : String(error),
          context,
        );
      }
      throw error;
    }
  }

  /**
   * The account for someone accepting an invitation, in the invitation's
   * transaction. InvitationService puts them in the organization and team.
   * @throws {UserAlreadyExistsError} When a user with the email already exists
   */
  async createOneForInvitation(
    values: UserAccountValues,
    manager: EntityManager,
  ): Promise<User> {
    const repository = manager.getRepository(UserEntity);

    if (await repository.exists({ where: { email: values.email } })) {
      throw new UserAlreadyExistsError(values.email);
    }

    const saved = await repository.save(
      repository.create({
        name: values.name || '',
        email: values.email,
        password: values.password,
      }),
    );

    this.logger.logWithContext(
      userLogs.createOneComplete.replace({
        id: saved.id,
        email: saved.email,
      }),
      {
        module: 'UserService',
        method: 'createOneForInvitation',
        ...this.contextService.getLoggingContext(),
        id: saved.id,
      },
    );

    return this.toUser(saved);
  }

  /**
   * Create the first bootstrap user if and only if no users exist.
   * Uses a transaction-scoped advisory lock to prevent race conditions.
   * @param values - Input parameters including email and password
   * @returns The created user domain object
   * @throws {UserFirstUserAlreadyCreatedError} When any user already exists
   */
  async createBootstrap(values: UserAccountValues): Promise<User> {
    const context = {
      module: 'UserService',
      method: 'createBootstrap',
      ...this.contextService.getLoggingContext(),
      email: values.email,
    };

    this.logger.logWithContext(
      userLogs.createBootstrapStarting.replace({ email: values.email }),
      context,
    );

    try {
      let createdUser: User | null = null;

      await this.userRepository.manager.transaction(
        async (transactionalEntityManager) => {
          await transactionalEntityManager.query(
            'SELECT pg_advisory_xact_lock($1)',
            [USER_BOOTSTRAP_ADVISORY_LOCK_KEY],
          );

          const rawCountResult = await transactionalEntityManager.query(
            'SELECT COUNT(*)::int AS count FROM "user"',
          );
          const existingUserCount = Number(rawCountResult?.[0]?.count || 0);

          if (existingUserCount > 0) {
            this.logger.errorWithContext(
              userLogs.createBootstrapFirstUserAlreadyCreatedError,
              '',
              context,
            );
            throw new UserFirstUserAlreadyCreatedError();
          }

          const transactionalUserRepository =
            transactionalEntityManager.getRepository(UserEntity);

          const entity = transactionalUserRepository.create({
            name: values.name || '',
            email: values.email,
            password: values.password,
          });

          // In no organization yet: the first organization is created next,
          // by this account (POST /v1/organization/bootstrap)
          const savedUser = await transactionalUserRepository.save(entity);
          createdUser = this.toUser(savedUser);
        },
      );

      if (!createdUser) {
        throw new Error('Failed to create bootstrap user');
      }

      this.logger.logWithContext(
        userLogs.createBootstrapComplete.replace({
          id: createdUser.id,
          email: createdUser.email,
        }),
        {
          ...context,
          id: createdUser.id,
        },
      );

      return createdUser;
    } catch (error) {
      if (!(error instanceof UserFirstUserAlreadyCreatedError)) {
        this.logger.errorWithContext(
          userLogs.createBootstrapUnexpectedError.replace({
            email: values.email,
            error: error instanceof Error ? error.message : String(error),
          }),
          error instanceof Error ? error.stack || '' : String(error),
          context,
        );
      }
      throw error;
    }
  }

  /**
   * Read bootstrap status used by frontend first-run flow.
   * @returns deployment mode and first-user availability
   */
  async readBootstrapStatus(): Promise<UserBootstrapStatus> {
    const context = {
      module: 'UserService',
      method: 'readBootstrapStatus',
      ...this.contextService.getLoggingContext(),
    };

    const existingUserCountResult = await this.userRepository.manager.query(
      'SELECT COUNT(*)::int AS count FROM "user"',
    );
    const existingUserCount = Number(existingUserCountResult?.[0]?.count || 0);

    this.logger.logWithContext(
      userLogs.readBootstrapStatusComplete.replace({
        count: existingUserCount.toString(),
      }),
      {
        ...context,
        count: existingUserCount,
      },
    );

    return {
      deploymentMode: 'homelab',
      canCreateFirstUser: existingUserCount === 0,
    };
  }

  /**
   * Read multiple users with optional filtering and pagination
   * @param values - Input parameters including optional filters and pagination
   * @returns Object containing total count and array of user domain objects
   */
  async readMany(values: UserReadManyInput): Promise<UserReadManyOutput> {
    const context = {
      module: 'UserService',
      method: 'readMany',
      ...this.contextService.getLoggingContext(),
    };

    this.logger.logWithContext(userLogs.readManyStarting, context);

    try {
      const queryBuilder = this.userRepository.createQueryBuilder('user');

      applyBaseReadManyFilters(queryBuilder, values);

      // Yourself, plus the people your .others grants reach
      secure(queryBuilder, userRecipe, 'readMany', values.caller);
      const total = await queryBuilder.getCount();

      if (values.sortKey && values.sortValue) {
        const order = values.sortValue === 'asc' ? 'ASC' : 'DESC';
        queryBuilder.orderBy(`user.${values.sortKey}`, order);
      } else {
        queryBuilder.orderBy('user.created_at', 'DESC');
      }

      if (values.skip) {
        queryBuilder.skip(values.skip);
      }
      if (values.limit) {
        queryBuilder.take(values.limit);
      }

      const entities = await queryBuilder.getMany();
      const results = entities.map((entity) => this.toUser(entity));

      this.logger.logWithContext(
        userLogs.readManyComplete.replace({
          total: total.toString(),
          returned: results.length.toString(),
        }),
        { ...context, total, returned: results.length },
      );

      return {
        total,
        results,
      };
    } catch (error) {
      this.logger.errorWithContext(
        userLogs.readManyUnexpectedError.replace({
          error: error instanceof Error ? error.message : String(error),
        }),
        error instanceof Error ? error.stack || '' : String(error),
        context,
      );
      throw error;
    }
  }

  /**
   * Read a single user by ID
   * @param values - Input containing the user identifier
   * @returns The user domain object
   * @throws {UserNotFoundError} When user is not found
   */
  async readOne(values: UserReadOneInput): Promise<User> {
    const identifier = values.id || values.email || 'unknown';
    const context = {
      module: 'UserService',
      method: 'readOne',
      ...this.contextService.getLoggingContext(),
      id: values.id || 'N/A',
      email: values.email || 'N/A',
    };

    this.logger.logWithContext(
      userLogs.readOneStarting.replace({ id: identifier }),
      context,
    );

    try {
      let entity: UserEntity | null = null;

      // Only someone this caller's grants reach is found
      if (values.id) {
        entity = await secure(
          this.userRepository
            .createQueryBuilder('user')
            .where('user.id = :id', { id: values.id }),
          userRecipe,
          'readOne',
          values.caller,
        ).getOne();
      } else if (values.email) {
        entity = await secure(
          this.userRepository
            .createQueryBuilder('user')
            .where('user.email = :email', { email: values.email }),
          userRecipe,
          'readOne',
          values.caller,
        ).getOne();
      }
      if (!entity) {
        this.logger.errorWithContext(
          userLogs.readOneNotFoundError.replace({ id: identifier }),
          '',
          context,
        );
        throw new UserNotFoundError(identifier);
      }

      this.logger.logWithContext(
        userLogs.readOneComplete.replace({
          id: entity.id,
          email: entity.email,
        }),
        { ...context, email: entity.email },
      );

      return this.toUser(entity);
    } catch (error) {
      if (!(error instanceof UserNotFoundError)) {
        this.logger.errorWithContext(
          userLogs.readOneUnexpectedError.replace({
            id: values.id,
            error: error instanceof Error ? error.message : String(error),
          }),
          error instanceof Error ? error.stack || '' : String(error),
          context,
        );
      }
      throw error;
    }
  }

  /**
   * Read the current authenticated user
   * @param values - Input containing the authenticated user context
   * @returns The user domain object
   * @throws {UserNotFoundError} When user is not found
   */
  async readOneMe(values: UserReadOneMeInput): Promise<User> {
    const context = {
      module: 'UserService',
      method: 'readOneMe',
      ...this.contextService.getLoggingContext(),
      id: callerLabel(values.caller),
    };

    this.logger.logWithContext(
      userLogs.readOneMeStarting.replace({ id: callerLabel(values.caller) }),
      context,
    );

    try {
      // `own`: only the caller's own row
      const entity = await secure(
        this.userRepository.createQueryBuilder('user'),
        userRecipe,
        'readOneMe',
        values.caller,
      ).getOne();

      if (!entity) {
        // This case should ideally not be hit if AuthorizationGuard works correctly
        // but is kept for defensive programming.
        this.logger.errorWithContext(
          userLogs.readOneMeNotFoundError.replace({
            id: callerLabel(values.caller),
          }),
          '',
          context,
        );
        throw new UserNotFoundError(callerLabel(values.caller));
      }

      this.logger.logWithContext(
        userLogs.readOneMeComplete.replace({
          id: entity.id,
          email: entity.email,
        }),
        { ...context, email: entity.email },
      );

      return this.toUser(entity);
    } catch (error) {
      if (!(error instanceof UserNotFoundError)) {
        this.logger.errorWithContext(
          userLogs.readOneMeUnexpectedError.replace({
            id: callerLabel(values.caller),
            error: error instanceof Error ? error.message : String(error),
          }),
          error instanceof Error ? error.stack || '' : String(error),
          context,
        );
      }
      throw error;
    }
  }

  /**
   * Update a user by ID
   * @param values - Input containing the user ID and update fields
   * @returns The updated user domain object
   * @throws {UserNotFoundError} When user is not found
   */
  async updateOne(values: UserUpdateOneInput): Promise<User> {
    const context = {
      module: 'UserService',
      method: 'updateOne',
      ...this.contextService.getLoggingContext(),
      id: values.id,
    };

    this.logger.logWithContext(
      userLogs.updateOneStarting.replace({ id: values.id }),
      context,
    );

    try {
      // Only someone this caller's grants reach is found
      const entity = await secure(
        this.userRepository
          .createQueryBuilder('user')
          .where('user.id = :id', { id: values.id }),
        userRecipe,
        'updateOne',
        values.caller,
      ).getOne();

      if (!entity) {
        this.logger.errorWithContext(
          userLogs.updateOneNotFoundError.replace({ id: values.id }),
          '',
          context,
        );
        throw new UserNotFoundError(values.id);
      }

      if (values.name !== undefined) {
        entity.name = values.name;
      }

      const savedUser = await this.userRepository.save(entity);

      this.logger.logWithContext(
        userLogs.updateOneComplete.replace({
          id: savedUser.id,
          email: savedUser.email,
        }),
        { ...context, email: savedUser.email },
      );

      return this.toUser(savedUser);
    } catch (error) {
      if (!(error instanceof UserNotFoundError)) {
        this.logger.errorWithContext(
          userLogs.updateOneUnexpectedError.replace({
            id: values.id,
            error: error instanceof Error ? error.message : String(error),
          }),
          error instanceof Error ? error.stack || '' : String(error),
          context,
        );
      }
      throw error;
    }
  }

  /**
   * Soft delete a user by ID
   * @param values - Input containing the user identifier
   * @returns void
   * @throws {UserNotFoundError} When user is not found
   */
  async deleteOne(values: UserDeleteOneInput): Promise<void> {
    const context = {
      module: 'UserService',
      method: 'deleteOne',
      ...this.contextService.getLoggingContext(),
      id: values.id,
    };

    this.logger.logWithContext(
      userLogs.deleteOneStarting.replace({ id: values.id }),
      context,
    );

    try {
      // Only someone this caller's grants reach is found
      const entity = await secure(
        this.userRepository
          .createQueryBuilder('user')
          .where('user.id = :id', { id: values.id }),
        userRecipe,
        'deleteOne',
        values.caller,
      ).getOne();

      if (!entity) {
        this.logger.errorWithContext(
          userLogs.deleteOneNotFoundError.replace({ id: values.id }),
          '',
          context,
        );
        throw new UserNotFoundError(values.id);
      }

      // An organization always has an owner (Trello KN5RHk0D): they
      // transfer it first, like on GitHub and Slack
      if ((await this.organizationService.countOwnedBy(values.id)) > 0) {
        this.logger.errorWithContext(
          userLogs.deleteOneOwnsOrganizationError.replace({ id: values.id }),
          '',
          context,
        );
        throw new UserOwnsOrganizationError();
      }

      await this.userRepository.softRemove(entity);

      await this.organizationUserService.deleteManyByUserId(values.id);

      // Cascade: a deleted user shouldn't leave active integrations (and
      // therefore their content) behind - same orchestrated-call shape
      // UserIntegrationService.deleteOne() already uses one level down
      // for its own cascade to content. No skip/limit passed - omitting
      // both returns every matching row unpaginated (see
      // UserIntegrationService.readMany), which is what a full cascade
      // needs here, not a page of results.
      const { results: userIntegrations } =
        await this.userIntegrationService.readMany({
          caller: systemCaller(
            "UserService.deleteOne, cascading to the user's integrations",
          ),
          inUserIds: [values.id],
        });

      this.logger.logWithContext(
        userLogs.deleteOneCascadingToUserIntegrations.replace({
          id: values.id,
          count: userIntegrations.length,
        }),
        context,
      );

      for (const userIntegration of userIntegrations) {
        await this.userIntegrationService.deleteOne({
          caller: systemCaller(
            "UserService.deleteOne, cascading to the user's integrations",
          ),
          id: userIntegration.id,
        });
      }

      this.logger.logWithContext(
        userLogs.deleteOneComplete.replace({ id: values.id }),
        context,
      );
    } catch (error) {
      if (!(error instanceof UserNotFoundError)) {
        this.logger.errorWithContext(
          userLogs.deleteOneUnexpectedError.replace({
            id: values.id,
            error: error instanceof Error ? error.message : String(error),
          }),
          error instanceof Error ? error.stack || '' : String(error),
          context,
        );
      }
      throw error;
    }
  }

  /**
   * Update a user's password by ID or email
   * NOTE: this is currently only used by the CLI and not by the controller
   * @param values - Input containing the user identifier (id or email) and new password
   * @returns The updated user domain object
   * @throws {UserNotFoundError} When user is not found
   */
  async updatePassword(values: UserUpdatePasswordInput): Promise<User> {
    const context = {
      module: 'UserService',
      method: 'updatePassword',
      ...this.contextService.getLoggingContext(),
      id: values.id || 'N/A',
      email: values.email || 'N/A',
    };

    // a user can send an id or email to update the password
    this.logger.logWithContext(
      userLogs.updatePasswordStarting.replace({
        id: values.id || 'N/A',
        email: values.email || 'N/A',
      }),
      context,
    );

    try {
      let entity: UserEntity | null = null;

      if (values.id) {
        entity = await this.userRepository.findOne({
          where: { id: values.id },
        });
      } else if (values.email) {
        entity = await this.userRepository.findOne({
          where: { email: values.email },
        });
      }

      if (!entity) {
        const identifier = values.id || values.email || 'unknown';
        this.logger.errorWithContext(
          userLogs.updatePasswordNotFoundError.replace({
            id: values.id || 'N/A',
            email: values.email || 'N/A',
          }),
          '',
          context,
        );
        throw new UserNotFoundError(identifier);
      }

      entity.password = values.password;

      const savedUser = await this.userRepository.save(entity);

      this.logger.logWithContext(
        userLogs.updatePasswordComplete.replace({
          id: savedUser.id,
          email: savedUser.email,
        }),
        { ...context, id: savedUser.id, email: savedUser.email },
      );

      return this.toUser(savedUser);
    } catch (error) {
      if (!(error instanceof UserNotFoundError)) {
        this.logger.errorWithContext(
          userLogs.updatePasswordUnexpectedError.replace({
            id: values.id || 'N/A',
            email: values.email || 'N/A',
            error: error instanceof Error ? error.message : String(error),
          }),
          error instanceof Error ? error.stack || '' : String(error),
          context,
        );
      }
      throw error;
    }
  }
}
