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
  UserNotFoundError,
  UserOwnsOrganizationError,
  UserSignUpClosedError,
} from './user.error';
import { userLogs } from './user.log';

import { UserIntegrationService } from '../user-integration/user-integration.service';
import {
  Organization,
  OrganizationService,
} from '../organization/organization.service';
import { OrganizationUserService } from '../organization-user/organization-user.service';
import { isSignUpAllowed } from '../../common/config/secrets';
import {
  systemCaller,
  Caller,
  callerLabel,
} from '../../common/permission/caller';
import { secure } from '../../common/permission/secure';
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

export interface UserSignUpInput extends UserAccountValues {
  organizationName: string;
}

export interface UserForInvitationValues extends UserAccountValues {
  organizationName: string;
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

export interface UserSignUpStatus {
  firstRun: boolean;
  canSignUp: boolean;
}

export interface UserSignUpOutput {
  user: User;
  organization: Organization;
}

// Taken by every sign-up, so "is this the first account?" has one answer
const USER_SIGN_UP_ADVISORY_LOCK_KEY = 424242;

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
   * Create an account in the default organization, with an organization of
   * its own unless it is the one creating the default organization. Only the
   * user:create command calls this, to let a server admin back in.
   * @throws {UserAlreadyExistsError} When a user with the email already exists
   */
  async createOneInDefault(values: UserAccountValues): Promise<User> {
    return this.create(
      values,
      'createOneInDefault',
      async (userId, manager) => {
        await this.organizationService.addUserToDefault(userId, manager);
        // Every account owns an organization (Trello BKWs6MvD)
        if (!(await this.organizationService.ownsAny(userId, manager))) {
          await this.organizationService.createForSignUp(
            { userId, name: values.name || values.email },
            manager,
          );
        }
      },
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
      if (!(error instanceof UserAlreadyExistsError)) {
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
   * The account for someone signing up from an invitation, in the
   * invitation's transaction, with the organization it owns. Joining the
   * inviting organization is a separate yes (InvitationService.acceptOne).
   * @throws {UserAlreadyExistsError} When a user with the email already exists
   */
  async createOneForInvitation(
    values: UserForInvitationValues,
    manager: EntityManager,
  ): Promise<UserSignUpOutput> {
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

    const organization = await this.organizationService.createForSignUp(
      { userId: saved.id, name: values.organizationName },
      manager,
    );

    return { user: this.toUser(saved), organization };
  }

  /**
   * Sign up: an account and the organization it owns, in one transaction
   * (Trello BKWs6MvD). The first account on an install always can, and its
   * organization becomes the default one. After that only with ALLOW_SIGNUP;
   * otherwise people join by invitation.
   * @throws {UserSignUpClosedError} When it isn't first run and sign-up is off
   * @throws {UserAlreadyExistsError} When a user with the email already exists
   */
  async signUp(values: UserSignUpInput): Promise<UserSignUpOutput> {
    const context = {
      module: 'UserService',
      method: 'signUp',
      ...this.contextService.getLoggingContext(),
      email: values.email,
    };

    this.logger.logWithContext(
      userLogs.signUpStarting.replace({ email: values.email }),
      context,
    );

    const result = await this.userRepository.manager.transaction(
      async (manager) => {
        await manager.query('SELECT pg_advisory_xact_lock($1)', [
          USER_SIGN_UP_ADVISORY_LOCK_KEY,
        ]);

        const firstRun = (await this.countUsers(manager)) === 0;
        if (!firstRun && !isSignUpAllowed()) {
          this.logger.errorWithContext(
            userLogs.signUpClosedError.replace({ email: values.email }),
            '',
            context,
          );
          throw new UserSignUpClosedError();
        }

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
        const organization = await this.organizationService.createForSignUp(
          { userId: saved.id, name: values.organizationName },
          manager,
        );

        return { user: this.toUser(saved), organization };
      },
    );

    this.logger.logWithContext(
      userLogs.signUpComplete.replace({
        id: result.user.id,
        email: result.user.email,
        organizationId: result.organization.id,
      }),
      { ...context, id: result.user.id },
    );

    return result;
  }

  /**
   * Whether this is first run, and whether anyone can sign up now
   */
  async readSignUpStatus(): Promise<UserSignUpStatus> {
    const count = await this.countUsers(this.userRepository.manager);

    this.logger.logWithContext(
      userLogs.readSignUpStatusComplete.replace({ count: count.toString() }),
      {
        module: 'UserService',
        method: 'readSignUpStatus',
        ...this.contextService.getLoggingContext(),
        count,
      },
    );

    return {
      firstRun: count === 0,
      canSignUp: count === 0 || isSignUpAllowed(),
    };
  }

  // Deleted accounts count: an install that once had one is past first run
  private async countUsers(manager: EntityManager): Promise<number> {
    const [row] = await manager.query(
      'SELECT COUNT(*)::int AS count FROM "user"',
    );
    return Number(row?.count || 0);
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
