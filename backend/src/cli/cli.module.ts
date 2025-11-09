import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SnakeNamingStrategy } from 'typeorm-naming-strategies';

import { UserCreateCommand } from '../v1/user/commands/user-create';
import { UserUpdatePasswordCommand } from '../v1/user/commands/user-update-password';
import { UserEntity } from '../v1/user/entities/user.entity';
import { UserService } from '../v1/user/user.service';

import {
  POSTGRES_URL,
  POSTGRES_PORT,
  POSTGRES_USERNAME,
  POSTGRES_PASSWORD,
  POSTGRES_DB,
} from '../common/config/secrets';

@Module({
  imports: [
    TypeOrmModule.forRoot({
      type: 'postgres',
      host: POSTGRES_URL || 'localhost',
      port: parseInt(POSTGRES_PORT) || 5432,
      username: POSTGRES_USERNAME || 'postgres',
      password: POSTGRES_PASSWORD || 'postgres',
      database: POSTGRES_DB || 'yew',
      autoLoadEntities: true,
      synchronize: false,
      logging: process.env.NODE_ENV === 'development',
      namingStrategy: new SnakeNamingStrategy(),
    }),

    // Import just the UserEntity directly, bypassing UserModule and its dependencies
    TypeOrmModule.forFeature([UserEntity]),
  ],
  providers: [
    UserService, // Provide UserService directly
    UserCreateCommand,
    UserUpdatePasswordCommand,
  ],
})
export class CliModule {}
