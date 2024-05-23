import { Injectable } from '@nestjs/common';

// system libs

import {
  ServiceOptionsCreateOne,
  ServiceOptionsReadMany,
  ServiceOptionsReadOne,
  ServiceOptionsDeleteOne,
} from '../../dto/services';

// DTOs

import { UserIntegrationGmailCreateOneBodyDTO } from './dto/create-one.dto';

import { UserIntegrationGmailReadManyQueryDTO } from './dto/read-many.dto';

// service options

export class ServiceOptionsUserIntegrationGmailCreateOne extends ServiceOptionsCreateOne {
  dto: UserIntegrationGmailCreateOneBodyDTO;
}

export class ServiceOptionsUserIntegrationGmailReadMany extends ServiceOptionsReadMany {
  dto: UserIntegrationGmailReadManyQueryDTO;
}

export class ServiceOptionsUserIntegrationGmailReadOne extends ServiceOptionsReadOne {}

export class ServiceOptionsUserIntegrationGmailDeleteOne extends ServiceOptionsDeleteOne {}

@Injectable()
export class UserIntegrationGmailService {
  createOne(options: ServiceOptionsUserIntegrationGmailCreateOne) {
    return 'This action adds a new user-integration-gmail record';
  }

  readMany(options: ServiceOptionsUserIntegrationGmailReadMany) {
    return {
      current: 1,
      total: 10,
      items: 10,
      results: [],
    };
  }

  readOne(options: ServiceOptionsUserIntegrationGmailReadOne) {
    return `This action returns a #${options._id} user-integration-gmail record`;
  }

  deleteOne(options: ServiceOptionsUserIntegrationGmailDeleteOne) {
    return `This action returns a #${options._id} user-integration-gmail record`;
  }
}
