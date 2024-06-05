import { Injectable } from '@nestjs/common';

// system libs

import { Logger } from '../../debug/logger';

import {
  ServiceValuesCreateOne,
  ServiceValuesReadMany,
  ServiceValuesReadOne,
  ServiceValuesDeleteOne,
} from '../../dto/services';

// DTOs

import { UserIntegrationGmailCreateOneBodyDTO } from './dto/create-one.dto';

import { UserIntegrationGmailReadManyQueryDTO } from './dto/read-many.dto';

// service values
// these classes are for type hinting when passing in values to service functions

export class ServiceValuesUserIntegrationGmailCreateOne extends ServiceValuesCreateOne {
  dto: UserIntegrationGmailCreateOneBodyDTO;
}

export class ServiceValuesUserIntegrationGmailReadMany extends ServiceValuesReadMany {
  dto: UserIntegrationGmailReadManyQueryDTO;
}

export class ServiceValuesUserIntegrationGmailReadOne extends ServiceValuesReadOne {}

export class ServiceValuesUserIntegrationGmailDeleteOne extends ServiceValuesDeleteOne {}

@Injectable()
export class UserIntegrationGmailService {
  createOne(values: ServiceValuesUserIntegrationGmailCreateOne) {
    Logger.log(values);
    return 'This action adds a new user-integration-gmail record';
  }

  readMany(values: ServiceValuesUserIntegrationGmailReadMany) {
    Logger.log(values);
    return {
      current: 1,
      total: 10,
      items: 10,
      results: [],
    };
  }

  readOne(values: ServiceValuesUserIntegrationGmailReadOne) {
    Logger.log(values);
    return `This action returns a #${values._id} user-integration-gmail record`;
  }

  deleteOne(values: ServiceValuesUserIntegrationGmailDeleteOne) {
    Logger.log(values);
    return `This action returns a #${values._id} user-integration-gmail record`;
  }
}
