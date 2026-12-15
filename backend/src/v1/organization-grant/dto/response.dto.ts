import { ApiProperty } from '@nestjs/swagger';

// Someone's grants in an organization, plus the baseline every member holds
// and every permission that can be given
export class OrganizationGrantReadManyResponseDTO {
  constructor(value: {
    organizationId: string;
    userId: string;
    results: string[];
    isOwner: boolean;
    baseline: string[];
    available: string[];
  }) {
    this.operation = 'organizationGrant.readMany';
    Object.assign(this, value);
  }

  @ApiProperty({ type: String })
  public operation: string;

  @ApiProperty({ type: String })
  public organizationId: string;

  @ApiProperty({ type: String })
  public userId: string;

  @ApiProperty({
    type: [String],
    description: 'Their grants, without the baseline',
    example: ['team.createOne'],
  })
  public results: string[];

  @ApiProperty({
    type: Boolean,
    description: 'Owners always hold `*`, and their grants cannot change',
  })
  public isOwner: boolean;

  @ApiProperty({
    type: [String],
    description: 'What every member holds without a grant',
  })
  public baseline: string[];

  @ApiProperty({ type: [String] })
  public available: string[];
}
