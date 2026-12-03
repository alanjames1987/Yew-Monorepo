import { ApiProperty } from '@nestjs/swagger';

import { BaseReadManyResponseDTO } from '../../../common/dto/responses';

export class GrantResult {
  @ApiProperty({ type: String })
  public id: string;

  @ApiProperty({ type: String })
  public userId: string;

  @ApiProperty({ type: String, nullable: true })
  public organizationId: string | null;

  @ApiProperty({ type: String, nullable: true })
  public teamId: string | null;

  @ApiProperty({ type: String, example: 'userIntegration.readMany.others' })
  public permission: string;

  @ApiProperty({ type: Date })
  public createdAt: Date;

  @ApiProperty({ type: Date })
  public updatedAt: Date;
}

export class GrantReadMeResponseDTO extends BaseReadManyResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'grant.readMe';
  }

  @ApiProperty({ type: [GrantResult] })
  public results: GrantResult[];
}
