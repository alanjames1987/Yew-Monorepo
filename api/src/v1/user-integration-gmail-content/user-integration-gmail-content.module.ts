// import { Module, forwardRef } from '@nestjs/common';

// import { MongooseModule } from '@nestjs/mongoose';

// // modules

// import { AuthorizationModule } from '../../auth/authorization.module';
// import { RabbitMQModule } from '../../module/rabbitmd.module';

// import { UserIntegrationGmailModule } from '../user-integration-gmail/user-integration-gmail.module';

// // controllers

// import { UserIntegrationGmailContentController } from './user-integration-gmail-content.controller';

// // schemas

// import {
//   UserIntegrationGmailContentEntity,
//   UserIntegrationGmailContentSchema,
// } from './entities/user-integration-gmail-content.entity';

// // services

// import { UserIntegrationGmailContentService } from './user-integration-gmail-content.service';

// @Module({
//   imports: [
//     MongooseModule.forFeature([
//       {
//         name: UserIntegrationGmailContentEntity.name,
//         schema: UserIntegrationGmailContentSchema,
//       },
//     ]),
//     forwardRef(() => AuthorizationModule),
//     forwardRef(() => UserIntegrationGmailModule),
//     forwardRef(() => RabbitMQModule),
//   ],
//   controllers: [UserIntegrationGmailContentController],
//   providers: [UserIntegrationGmailContentService],
// })
// export class UserIntegrationGmailContentModule {}
