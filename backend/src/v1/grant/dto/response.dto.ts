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

// Every grant in one organization or on one team, plus every permission that
// can be granted, for the permissions screen
export class GrantReadManyResponseDTO {
  constructor(value: { results: GrantResult[]; available: string[] }) {
    this.operation = 'grant.readMany';
    Object.assign(this, value);
  }

  @ApiProperty({ type: String })
  public operation: string;

  @ApiProperty({ type: [GrantResult] })
  public results: GrantResult[];

  @ApiProperty({ type: [String] })
  public available: string[];
}

export class GrantPeopleReach {
  @ApiProperty({ type: String, example: 'userIntegration' })
  public key: string;

  @ApiProperty({ type: String, example: 'Integrations' })
  public label: string;

  @ApiProperty({ type: [String] })
  public userIds: string[];
}

export class GrantOrganizationReach {
  @ApiProperty({ type: String, example: 'embeddingConfig' })
  public key: string;

  @ApiProperty({ type: String, example: 'Embedding configs' })
  public label: string;

  @ApiProperty({ type: Boolean })
  public canRead: boolean;

  @ApiProperty({ type: Boolean })
  public canUpdate: boolean;
}

export class GrantPreviewResponseDTO {
  constructor(value: {
    people: GrantPeopleReach[];
    organization: GrantOrganizationReach[];
  }) {
    this.operation = 'grant.preview';
    Object.assign(this, value);
  }

  @ApiProperty({ type: String })
  public operation: string;

  @ApiProperty({ type: [GrantPeopleReach] })
  public people: GrantPeopleReach[];

  @ApiProperty({ type: [GrantOrganizationReach] })
  public organization: GrantOrganizationReach[];
}
