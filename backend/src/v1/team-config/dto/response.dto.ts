import { ApiProperty } from '@nestjs/swagger';

export class TeamConfigResult {
  @ApiProperty({ type: String }) public teamId: string;
  @ApiProperty({ type: String, nullable: true })
  public embeddingConfigId: string | null;
  @ApiProperty({ type: String, nullable: true })
  public ragConfigId: string | null;
  @ApiProperty({ type: String, nullable: true })
  public agentConfigId: string | null;
  @ApiProperty({ type: String, nullable: true })
  public rerankConfigId: string | null;
  @ApiProperty({ type: String, nullable: true })
  public citationConfigId: string | null;
}

export class TeamConfigResponseDTO {
  constructor(operation: string, result: TeamConfigResult) {
    this.operation = operation;
    this.result = result;
  }

  @ApiProperty({ type: String }) public operation: string;
  @ApiProperty({ type: TeamConfigResult }) public result: TeamConfigResult;
}
