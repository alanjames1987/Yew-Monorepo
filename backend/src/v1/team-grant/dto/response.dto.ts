import { ApiProperty } from '@nestjs/swagger';

// A team's permissions, plus every permission that can be given
export class TeamGrantReadManyResponseDTO {
  constructor(value: {
    teamId: string;
    results: string[];
    available: string[];
  }) {
    this.operation = 'teamGrant.readMany';
    Object.assign(this, value);
  }

  @ApiProperty({ type: String })
  public operation: string;

  @ApiProperty({ type: String })
  public teamId: string;

  @ApiProperty({ type: [String], example: ['search.results'] })
  public results: string[];

  @ApiProperty({ type: [String] })
  public available: string[];
}
