import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';

export class TeamUserIntegrationCreateOneBodyDTO {
  constructor(value: any) {
    Object.assign(this, value);
  }

  @ApiProperty({ type: String })
  @IsUUID()
  public teamId: string;

  @ApiProperty({ type: String })
  @IsUUID()
  public userIntegrationId: string;
}

export class TeamUserIntegrationReadManyQueryDTO {
  constructor(value: any) {
    Object.assign(this, value);
  }

  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsUUID()
  public teamId?: string;

  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsUUID()
  public userIntegrationId?: string;
}
