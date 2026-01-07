import { Module, Global, Injectable, OnModuleDestroy } from '@nestjs/common';
import { default as RedisClient } from 'ioredis';
import {
  REDIS_HOST,
  REDIS_PORT,
  REDIS_PASSWORD,
  REDIS_DB,
} from '../config/secrets';

@Injectable()
class RedisService implements OnModuleDestroy {
  private readonly client: RedisClient;

  constructor() {
    this.client = new RedisClient({
      host: REDIS_HOST || 'localhost',
      port: parseInt(REDIS_PORT || '6379'),
      password: REDIS_PASSWORD || undefined,
      db: parseInt(REDIS_DB || '0'),
    });
  }

  getClient(): RedisClient {
    return this.client;
  }

  async onModuleDestroy() {
    await this.client.quit();
  }
}

@Global()
@Module({
  providers: [
    RedisService,
    {
      provide: 'REDIS_CLIENT',
      useFactory: (redisService: RedisService) => {
        return redisService.getClient();
      },
      inject: [RedisService],
    },
  ],
  exports: ['REDIS_CLIENT'],
})
export class RedisModule {}
