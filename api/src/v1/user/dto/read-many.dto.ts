import { ApiPropertyOptional } from '@nestjs/swagger';

// system libs

import { BaseReadManyQueryDTO } from '../../../dto/requests';

import { BaseReadManyResponseDTO } from '../../../dto/responses';

// schemas

import { UserEntity } from '../entities/user.entity';

export class UserReadManyQueryDTO extends BaseReadManyQueryDTO {
  @ApiPropertyOptional({
    description: 'emails to include in the filtered results.',
    example: ['test@test.com'],
  })
  inEmails: string[];

  @ApiPropertyOptional({
    description: 'emails to exclude from the filtered results.',
    example: ['test@test.com'],
  })
  ninEmails: string[];
}

export class UserReadManyResponseDTO extends BaseReadManyResponseDTO {
  operation: string = 'readMany.user';

  constructor(value: any) {
    super(value);

    if (value.results) {
      // remove the password from the response
      const results = value.results.map((result: UserEntity) => {
        const safe = JSON.parse(JSON.stringify(result));
        delete safe.password;
        return safe;
      });
      this.results = results;
    }
  }
}
