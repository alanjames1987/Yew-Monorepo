import { ApiProperty } from '@nestjs/swagger';

import {
  BaseReadManyResponseDTO,
  BaseReadOneResponseDTO,
} from '../../../common/dto/responses';

import { UserReadManyQueryDTO } from './request.dto';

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

export class UserCreateOneResponseDTO extends BaseReadOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'user.createOne';
    Object.assign(this, value);
  }

  @ApiProperty({
    type: UserResult,
    description: 'Created user details',
  })
  public result: UserResult;
}

export class UserCreateBootstrapResponseDTO extends BaseReadOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'user.createBootstrap';
    Object.assign(this, value);
  }

  @ApiProperty({
    type: UserResult,
    description: 'Created bootstrap user details',
  })
  public result: UserResult;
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

export class UserBootstrapStatusResult {
  @ApiProperty({
    type: String,
    example: 'homelab',
    description: 'Deployment mode for signup behavior',
  })
  public deploymentMode: string;

  @ApiProperty({
    type: Boolean,
    example: true,
    description: 'Whether first user can be created from bootstrap endpoint',
  })
  public canCreateFirstUser: boolean;
}

export class UserReadBootstrapStatusResponseDTO extends BaseReadOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'user.readBootstrapStatus';
    Object.assign(this, value);
  }

  @ApiProperty({
    type: UserBootstrapStatusResult,
    description: 'Bootstrap status',
  })
  public result: UserBootstrapStatusResult;
}
