import { ApiProperty } from '@nestjs/swagger';

export class TeamUserIntegrationResult {
  @ApiProperty({ type: String }) public id: string;
  @ApiProperty({ type: String }) public teamId: string;
  @ApiProperty({ type: String }) public userIntegrationId: string;
  @ApiProperty({ type: String }) public teamName: string;
  @ApiProperty({ type: String }) public organizationId: string;
  @ApiProperty({ type: String }) public userIntegrationName: string;
  @ApiProperty({ type: String }) public userIntegrationDomain: string;
  @ApiProperty({ type: String }) public ownerUserId: string;
  @ApiProperty({ type: Date }) public createdAt: Date;
}

export class TeamUserIntegrationCreateOneResponseDTO {
  constructor(value: { result: TeamUserIntegrationResult }) {
    this.operation = 'teamUserIntegration.createOne';
    Object.assign(this, value);
  }

  @ApiProperty({ type: String }) public operation: string;
  @ApiProperty({ type: TeamUserIntegrationResult })
  public result: TeamUserIntegrationResult;
}

export class TeamUserIntegrationReadManyResponseDTO {
  constructor(value: { results: TeamUserIntegrationResult[] }) {
    this.operation = 'teamUserIntegration.readMany';
    Object.assign(this, value);
  }

  @ApiProperty({ type: String }) public operation: string;
  @ApiProperty({ type: [TeamUserIntegrationResult] })
  public results: TeamUserIntegrationResult[];
}
