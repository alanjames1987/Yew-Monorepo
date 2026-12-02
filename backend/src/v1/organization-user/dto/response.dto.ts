import { ApiProperty } from '@nestjs/swagger';

import {
  BaseCreateOneResponseDTO,
  BaseReadOneResponseDTO,
  BaseReadManyResponseDTO,
} from '../../../common/dto/responses';

export class OrganizationUserResult {
  @ApiProperty({ type: String })
  public id: string;

  @ApiProperty({ type: String })
  public organizationId: string;

  @ApiProperty({ type: String })
  public userId: string;

  @ApiProperty({ type: Date })
  public createdAt: Date;

  @ApiProperty({ type: Date })
  public updatedAt: Date;
}

export class OrganizationUserCreateOneResponseDTO extends BaseCreateOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'organizationUser.createOne';
  }

  @ApiProperty({ type: OrganizationUserResult })
  public result: OrganizationUserResult;
}

export class OrganizationUserReadOneResponseDTO extends BaseReadOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'organizationUser.readOne';
  }

  @ApiProperty({ type: OrganizationUserResult })
  public result: OrganizationUserResult;
}

export class OrganizationUserReadManyResponseDTO extends BaseReadManyResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'organizationUser.readMany';
  }

  @ApiProperty({ type: [OrganizationUserResult] })
  public results: OrganizationUserResult[];
}
