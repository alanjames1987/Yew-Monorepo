import { ApiProperty } from '@nestjs/swagger';

import {
  BaseCreateOneResponseDTO,
  BaseReadOneResponseDTO,
  BaseReadManyResponseDTO,
  BaseUpdateOneResponseDTO,
} from '../../../common/dto/responses';

export class OrganizationResult {
  @ApiProperty({ type: String })
  public id: string;

  @ApiProperty({ type: String })
  public name: string;

  @ApiProperty({ type: Boolean })
  public isDefault: boolean;

  @ApiProperty({
    type: String,
    description: 'The owner, who always has every permission in it',
  })
  public ownerUserId: string;

  @ApiProperty({ type: Date })
  public createdAt: Date;

  @ApiProperty({ type: Date })
  public updatedAt: Date;
}

export class OrganizationCreateOneResponseDTO extends BaseCreateOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'organization.createOne';
  }

  @ApiProperty({ type: OrganizationResult })
  public result: OrganizationResult;
}

export class OrganizationReadOneResponseDTO extends BaseReadOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'organization.readOne';
  }

  @ApiProperty({ type: OrganizationResult })
  public result: OrganizationResult;
}

export class OrganizationReadManyResponseDTO extends BaseReadManyResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'organization.readMany';
  }

  @ApiProperty({ type: [OrganizationResult] })
  public results: OrganizationResult[];
}

export class OrganizationUpdateOneResponseDTO extends BaseUpdateOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'organization.updateOne';
  }

  @ApiProperty({ type: OrganizationResult })
  public result: OrganizationResult;
}

export class OrganizationCreateBootstrapResponseDTO extends BaseCreateOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'organization.createBootstrap';
  }

  @ApiProperty({ type: OrganizationResult })
  public result: OrganizationResult;
}

export class OrganizationBootstrapStatusResult {
  @ApiProperty({
    type: Boolean,
    example: true,
    description:
      'Whether the first organization can be created from the bootstrap endpoint',
  })
  public canCreateFirstOrganization: boolean;
}

export class OrganizationReadBootstrapStatusResponseDTO extends BaseReadOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'organization.readBootstrapStatus';
  }

  @ApiProperty({ type: OrganizationBootstrapStatusResult })
  public result: OrganizationBootstrapStatusResult;
}

export class OrganizationTransferOneResponseDTO extends BaseUpdateOneResponseDTO {
  constructor(value: any) {
    super(value);
    this.operation = 'organization.transferOne';
  }

  @ApiProperty({ type: OrganizationResult })
  public result: OrganizationResult;
}
