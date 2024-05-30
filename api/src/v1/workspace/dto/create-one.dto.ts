import { ApiProperty } from '@nestjs/swagger';

import { IsString } from 'class-validator';

// system libs

import { BaseCreateOneResponseDTO } from '../../../dto/responses';

export class WorkspaceCreateOneBodyDTO {
  @ApiProperty({
    type: String,
    example: 'Yew',
  })
  @IsString()
  name: string;
}

export class WorkspaceCreateOneResponseDTO extends BaseCreateOneResponseDTO {
  operation: string = 'createOne.workspace';
}
