import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthorizationModule } from '../../common/auth/authorization.module';

import { TutorialStatusEntity } from './entities/tutorial-status.entity';

import { TutorialStatusController } from './tutorial-status.controller';

import { TutorialStatusService } from './tutorial-status.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([TutorialStatusEntity]),
    forwardRef(() => AuthorizationModule),
  ],
  controllers: [TutorialStatusController],
  providers: [TutorialStatusService],
  exports: [TutorialStatusService],
})
export class TutorialStatusModule {}
