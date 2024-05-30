import { ApiProperty } from '@nestjs/swagger';

import { IsString } from 'class-validator';

// system libs

import { BaseCreateOneResponseDTO } from '../../../dto/responses';

export class AgentCreateOneBodyDTO {
  @ApiProperty({
    type: String,
  })
  @IsString()
  message: string;
}

export class AgentCreateOneResponseDTO extends BaseCreateOneResponseDTO {
  operation: string = 'createOne.agent';
}
