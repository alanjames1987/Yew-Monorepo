import { Controller, Get } from '@nestjs/common';
import { GrantPublic } from './common/auth/grant.decorator';

@GrantPublic('The API root says nothing about anyone')
@Controller('')
export class RootController {
  @Get()
  async root(): Promise<any> {
    return '';
  }
}
