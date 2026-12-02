import { ApiProperty } from '@nestjs/swagger';

import {
  BaseCreateOneResponseDTO,
  BaseReadOneResponseDTO,
  BaseReadManyResponseDTO,
  BaseUpdateOneResponseDTO,
} from '../../../common/dto/responses';

export class TeamResult {
  @ApiProperty({ type: String })
  public id: string;

  @ApiProperty({ type: String })
  public organizationId: string;

  @ApiProperty({ type: String })
  public name: string;

  @ApiProperty({ type: Boolean })
  public isDefault: boolean;

  @ApiProperty({ type: Date })
  public createdAt: Date;

  @ApiProperty({ type: Date })
  public updatedAt: Date;
}

export class TeamCreateOneResponseDTO extends BaseCreateOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'team.createOne';
  }

  @ApiProperty({ type: TeamResult })
  public result: TeamResult;
}

export class TeamReadOneResponseDTO extends BaseReadOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'team.readOne';
  }

  @ApiProperty({ type: TeamResult })
  public result: TeamResult;
}

export class TeamReadManyResponseDTO extends BaseReadManyResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'team.readMany';
  }

  @ApiProperty({ type: [TeamResult] })
  public results: TeamResult[];
}

export class TeamUpdateOneResponseDTO extends BaseUpdateOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'team.updateOne';
  }

  @ApiProperty({ type: TeamResult })
  public result: TeamResult;
}
