import { ApiProperty } from '@nestjs/swagger';
import {
  BaseReadOneResponseDTO,
  BaseReadManyResponseDTO,
} from '../../../common/dto/responses';
import { UserSession } from '../user-session.service';

export class UserSessionResult {
  @ApiProperty({ description: 'Session unique identifier' })
  public id: string;

  @ApiProperty({ description: 'Session ID (Redis key)' })
  public sessionId: string;

  @ApiProperty({ description: 'User ID' })
  public userId: string;

  @ApiProperty({ description: 'IP address', required: false })
  public ipAddress: string | null;

  @ApiProperty({ description: 'User agent string', required: false })
  public userAgent: string | null;

  @ApiProperty({ description: 'Session expiration time' })
  public expiresAt: Date;

  @ApiProperty({ description: 'Last time session was accessed' })
  public lastAccessedAt: Date;

  @ApiProperty({ description: 'Session creation time' })
  public createdAt: Date;

  @ApiProperty({ description: 'Session last update time' })
  public updatedAt: Date;
}

export class UserSessionReadOneResponseDTO extends BaseReadOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'userSession.readOne';
    Object.assign(this, value);
  }

  @ApiProperty({ type: UserSessionResult })
  public result: UserSession;
}

export class UserSessionReadManyResponseDTO extends BaseReadManyResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'userSession.readMany';
    Object.assign(this, value);
  }

  @ApiProperty({ type: [UserSessionResult] })
  public results: UserSession[];
}

export class UserSessionCreateOneResponseDTO extends BaseReadOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'userSession.createOne';
    Object.assign(this, value);
  }

  @ApiProperty({ type: UserSessionResult })
  public result: UserSession;
}

export class UserSessionDeleteResponseDTO extends BaseReadOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'userSession.deleteOne';
    Object.assign(this, value);
  }

  @ApiProperty({
    type: 'object',
    properties: {
      success: { type: 'boolean', example: true },
    },
  })
  public result: { success: boolean };
}
