import { ApiProperty } from '@nestjs/swagger';

import { IsString } from 'class-validator';

// system libs

import { BaseCreateOneResponseDTO } from '../../../dto/responses';

export class UserWorkspaceCreateOneBodyDTO {
  @ApiProperty({
    type: String,
    example: 'Yew',
  })
  @IsString()
  name: string;
}

export class UserWorkspaceCreateOneResponseDTO extends BaseCreateOneResponseDTO {
  operation: string = 'createOne.userWorkspace';
}
