import { ApiProperty } from '@nestjs/swagger';

import {
  BaseReadManyResponseDTO,
  BaseReadOneResponseDTO,
} from '../../../common/dto/responses';

import { UserReadManyQueryDTO } from './request.dto';
import { OrganizationResult } from '../../organization/dto/response.dto';

export class UserResult {
  @ApiProperty({
    type: String,
    example: '123e4567-e89b-12d3-a456-426614174000',
    description: 'User unique identifier',
  })
  public id: string;

  @ApiProperty({
    type: String,
    example: 'John Doe',
    description: 'User full name',
  })
  public name: string;

  @ApiProperty({
    type: String,
    example: 'test@test.com',
    description: 'User email address',
  })
  public email: string;

  @ApiProperty({
    type: Date,
    example: '2025-01-01T00:00:00.000Z',
    description: 'User creation timestamp',
  })
  public createdAt: Date;

  @ApiProperty({
    type: Date,
    example: '2025-01-01T00:00:00.000Z',
    description: 'User last update timestamp',
  })
  public updatedAt: Date;
}

export class UserReadManyResponseDTO extends BaseReadManyResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'user.readMany';
    Object.assign(this, value);
  }

  @ApiProperty({
    type: UserReadManyQueryDTO,
    description: 'The query parameters used for this request',
  })
  public query: UserReadManyQueryDTO;

  @ApiProperty({
    type: [UserResult],
    description: 'List of users',
  })
  public results: UserResult[];
}

export class UserReadOneResponseDTO extends BaseReadOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'user.readOne';
    Object.assign(this, value);
  }

  @ApiProperty({
    type: UserResult,
    description: 'User details',
  })
  public result: UserResult;
}

export class UserReadOneMeResponseDTO extends BaseReadOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'user.readOneMe';
    Object.assign(this, value);
  }

  @ApiProperty({
    type: UserResult,
    description: 'Current user details',
  })
  public result: UserResult;

  @ApiProperty({
    type: [String],
    description:
      "Every permission the caller's teams hold, so the app can hide what they can't use",
  })
  public permissions: string[];
}

export class UserSignUpResult {
  @ApiProperty({ type: UserResult })
  public user: UserResult;

  @ApiProperty({
    type: OrganizationResult,
    description: 'The organization the new account owns',
  })
  public organization: OrganizationResult;
}

export class UserSignUpResponseDTO extends BaseReadOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'user.signUp';
    Object.assign(this, value);
  }

  @ApiProperty({ type: UserSignUpResult })
  public result: UserSignUpResult;
}

export class UserUpdateOneResponseDTO extends BaseReadOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'user.updateOne';
    Object.assign(this, value);
  }

  @ApiProperty({
    type: UserResult,
    description: 'Updated user details',
  })
  public result: UserResult;
}

export class UserSignUpStatusResult {
  @ApiProperty({
    type: Boolean,
    description: 'No account exists yet: the first one sets up the install',
  })
  public firstRun: boolean;

  @ApiProperty({
    type: Boolean,
    description:
      'Whether anyone can sign up now: on first run, or with ALLOW_SIGNUP',
  })
  public canSignUp: boolean;
}

export class UserReadSignUpStatusResponseDTO extends BaseReadOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'user.readSignUpStatus';
    Object.assign(this, value);
  }

  @ApiProperty({ type: UserSignUpStatusResult })
  public result: UserSignUpStatusResult;
}
