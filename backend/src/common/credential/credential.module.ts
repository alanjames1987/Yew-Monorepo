import { Module, DynamicModule, Global } from '@nestjs/common';
import { CredentialService } from './credential.service';
import { CustomLoggerService } from '../logger/logger.service';
import { ContextService } from '../context/context.service';
import { UserIntegrationModule } from '../../v1/user-integration/user-integration.module';
import { UserIntegrationService } from '../../v1/user-integration/user-integration.service';

@Global()
@Module({})
export class CredentialModule {
  static forRoot(redisConnectionUrl: string): DynamicModule {
    return {
      module: CredentialModule,
      imports: [UserIntegrationModule],
      providers: [
        {
          provide: 'REDIS_CONNECTION_URL',
          useValue: redisConnectionUrl,
        },
        {
          provide: CredentialService,
          useFactory: (
            logger: CustomLoggerService,
            contextService: ContextService,
            userIntegrationService: UserIntegrationService,
            redisUrl: string,
          ) => {
            return new CredentialService(
              logger,
              contextService,
              userIntegrationService,
              redisUrl,
            );
          },
          inject: [
            CustomLoggerService,
            ContextService,
            UserIntegrationService,
            'REDIS_CONNECTION_URL',
          ],
        },
      ],
      exports: [CredentialService],
    };
  }
}
