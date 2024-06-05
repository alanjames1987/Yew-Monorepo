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

import { UserIntegrationGoogleCalendarCreateOneBodyDTO } from './dto/create-one.dto';

import { UserIntegrationGoogleCalendarReadManyQueryDTO } from './dto/read-many.dto';

// service values
// these classes are for type hinting when passing in values to service functions

export class ServiceValuesUserIntegrationGoogleCalendarCreateOne extends ServiceValuesCreateOne {
  dto: UserIntegrationGoogleCalendarCreateOneBodyDTO;
}

export class ServiceValuesUserIntegrationGoogleCalendarReadMany extends ServiceValuesReadMany {
  dto: UserIntegrationGoogleCalendarReadManyQueryDTO;
}

export class ServiceValuesUserIntegrationGoogleCalendarReadOne extends ServiceValuesReadOne {}

export class ServiceValuesUserIntegrationGoogleCalendarDeleteOne extends ServiceValuesDeleteOne {}

@Injectable()
export class UserIntegrationGoogleCalendarService {
  createOne(values: ServiceValuesUserIntegrationGoogleCalendarCreateOne) {
    Logger.log(values);
    return 'This action adds a new user-integration-google-calendar record';
  }

  readMany(values: ServiceValuesUserIntegrationGoogleCalendarReadMany) {
    Logger.log(values);
    return {
      current: 1,
      total: 10,
      items: 10,
      results: [],
    };
  }

  readOne(values: ServiceValuesUserIntegrationGoogleCalendarReadOne) {
    return `This action returns a #${values._id} user-integration-google-calendar record`;
  }

  deleteOne(values: ServiceValuesUserIntegrationGoogleCalendarDeleteOne) {
    return `This action returns a #${values._id} user-integration-google-calendar record`;
  }
}
