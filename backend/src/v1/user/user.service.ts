import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import {
  BaseReadManyInput,
  applyBaseReadManyFilters,
} from '../../common/service/input';

import { UserEntity } from './entities/user.entity';

import { UserNotFoundError, UserAlreadyExistsError } from './user.error';

// Domain Types

export interface User {
  id: string;
  name: string;
  email: string;
  createdAt: Date;
  updatedAt: Date;
}

// inputs

export interface UserCreateOneInput {
  user?: User;
  name?: string;
  email: string;
  password: string;
}

export interface UserReadManyInput extends BaseReadManyInput {
  user?: User;
  email?: string;
  name?: string;
}

export interface UserReadOneInput {
  user?: User | string; // string is for the system during auth
  id: string;
}

export interface UserReadOneMeInput {
  user?: User;
}

export interface UserUpdateOneInput {
  user?: User;
  id: string;
  name?: string;
}

export interface UserDeleteOneInput {
  user?: User;
  id: string;
}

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

// Service

@Injectable()
export class UserService {
  constructor(
    @InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,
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
   * Create a new user
   * @param values - Input parameters including email and password
   * @returns The created user domain object
   * @throws {UserAlreadyExistsError} When a user with the email already exists
   */
  async createOne(values: UserCreateOneInput): Promise<User> {
    // Check if user already exists
    const existingUser = await this.userRepository.findOne({
      where: { email: values.email },
    });

    if (existingUser) {
      throw new UserAlreadyExistsError(values.email);
    }

    const user = this.userRepository.create({
      name: values.name || '',
      email: values.email,
      password: values.password,
    });

    const savedUser = await this.userRepository.save(user);
    return this.toUser(savedUser);
  }

  /**
   * Read multiple users with optional filtering and pagination
   * @param values - Input parameters including optional filters and pagination
   * @returns Object containing total count and array of user domain objects
   */
  async readMany(values: UserReadManyInput): Promise<UserReadManyOutput> {
    const queryBuilder = this.userRepository.createQueryBuilder('user');

    applyBaseReadManyFilters(queryBuilder, values);

    // TODO: fully remove this functionality
    // user management is v2
    // if (values?.email) {
    //   queryBuilder.andWhere('user.email = :email', {
    //     email: values.email,
    //   });
    // }

    // if (values?.name) {
    //   queryBuilder.andWhere('user.name LIKE :name', {
    //     name: `%${values.name}%`,
    //   });
    // }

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

    return {
      total,
      results,
    };
  }

  /**
   * Read a single user by ID
   * @param values - Input containing the user identifier
   * @returns The user domain object
   * @throws {UserNotFoundError} When user is not found
   */
  async readOne(values: UserReadOneInput): Promise<User> {
    const entity = await this.userRepository.findOne({
      where: { id: values.id },
    });

    if (!entity) {
      throw new UserNotFoundError(values.id);
    }

    return this.toUser(entity);
  }

  /**
   * Read the current authenticated user
   * @param values - Input containing the authenticated user context
   * @returns The user domain object
   * @throws {UserNotFoundError} When user is not found
   */
  async readOneMe(values: UserReadOneMeInput): Promise<User> {
    if (!values.user?.id) {
      throw new UserNotFoundError('current user');
    }

    const entity = await this.userRepository.findOne({
      where: { id: values.user.id },
    });

    if (!entity) {
      throw new UserNotFoundError(values.user.id);
    }

    return this.toUser(entity);
  }

  /**
   * Update a user by ID
   * @param values - Input containing the user ID and update fields
   * @returns The updated user domain object
   * @throws {UserNotFoundError} When user is not found
   */
  async updateOne(values: UserUpdateOneInput): Promise<User> {
    const entity = await this.userRepository.findOne({
      where: { id: values.id },
    });

    if (!entity) {
      throw new UserNotFoundError(values.id);
    }

    if (values.name !== undefined) {
      entity.name = values.name;
    }

    const savedUser = await this.userRepository.save(entity);
    return this.toUser(savedUser);
  }

  /**
   * Soft delete a user by ID
   * @param values - Input containing the user identifier
   * @returns void
   * @throws {UserNotFoundError} When user is not found
   */
  async deleteOne(values: UserDeleteOneInput): Promise<void> {
    const entity = await this.userRepository.findOne({
      where: { id: values.id },
    });

    if (!entity) {
      throw new UserNotFoundError(values.id);
    }

    await this.userRepository.softRemove(entity);
  }

  /**
   * Update a user's password by ID or email
   * @param values - Input containing the user identifier (id or email) and new password
   * @returns The updated user domain object
   * @throws {UserNotFoundError} When user is not found
   */
  async updatePassword(values: UserUpdatePasswordInput): Promise<User> {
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
      throw new UserNotFoundError(identifier);
    }

    entity.password = values.password;

    const savedUser = await this.userRepository.save(entity);
    return this.toUser(savedUser);
  }
}
