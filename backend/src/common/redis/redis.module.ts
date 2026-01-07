import { Module, Global } from '@nestjs/common';
import { default as RedisClient } from 'ioredis';
import {
  REDIS_HOST,
  REDIS_PORT,
  REDIS_PASSWORD,
  REDIS_DB,
} from '../config/secrets';

@Global()
@Module({
  providers: [
    {
      provide: 'REDIS_CLIENT',
      useFactory: () => {
        return new RedisClient({
          host: REDIS_HOST || 'localhost',
          port: parseInt(REDIS_PORT || '6379'),
          password: REDIS_PASSWORD || undefined,
          db: parseInt(REDIS_DB || '0'),
        });
      },
    },
  ],
  exports: ['REDIS_CLIENT'],
})
export class RedisModule {}
