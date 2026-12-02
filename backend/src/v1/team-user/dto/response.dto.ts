import { ApiProperty } from '@nestjs/swagger';

import {
  BaseCreateOneResponseDTO,
  BaseReadOneResponseDTO,
  BaseReadManyResponseDTO,
} from '../../../common/dto/responses';

export class TeamUserResult {
  @ApiProperty({ type: String })
  public id: string;

  @ApiProperty({ type: String })
  public organizationId: string;

  @ApiProperty({ type: String })
  public teamId: string;

  @ApiProperty({ type: String })
  public userId: string;

  @ApiProperty({ type: Date })
  public createdAt: Date;

  @ApiProperty({ type: Date })
  public updatedAt: Date;
}

export class TeamUserCreateOneResponseDTO extends BaseCreateOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'teamUser.createOne';
  }

  @ApiProperty({ type: TeamUserResult })
  public result: TeamUserResult;
}

export class TeamUserReadOneResponseDTO extends BaseReadOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'teamUser.readOne';
  }

  @ApiProperty({ type: TeamUserResult })
  public result: TeamUserResult;
}

export class TeamUserReadManyResponseDTO extends BaseReadManyResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'teamUser.readMany';
  }

  @ApiProperty({ type: [TeamUserResult] })
  public results: TeamUserResult[];
}
