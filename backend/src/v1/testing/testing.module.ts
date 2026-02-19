import { Module } from '@nestjs/common';

// controllers
import { TestingController } from './testing.controller';

// services
import { TestingService } from './testing.service';

@Module({
  imports: [],
  controllers: [TestingController],
  providers: [TestingService],
})
export class TestingModule {}
