import { Injectable } from '@nestjs/common';

// system libs

import {
  ServiceOptionsCreateOne,
  ServiceOptionsReadMany,
  ServiceOptionsReadOne,
  ServiceOptionsDeleteOne,
} from '../../dto/services';

// DTOs

import { UserIntegrationGoogleCalendarCreateOneBodyDTO } from './dto/create-one.dto';

import { UserIntegrationGoogleCalendarReadManyQueryDTO } from './dto/read-many.dto';

// service options

export class ServiceOptionsUserIntegrationGoogleCalendarCreateOne extends ServiceOptionsCreateOne {
  dto: UserIntegrationGoogleCalendarCreateOneBodyDTO;
}

export class ServiceOptionsUserIntegrationGoogleCalendarReadMany extends ServiceOptionsReadMany {
  dto: UserIntegrationGoogleCalendarReadManyQueryDTO;
}

export class ServiceOptionsUserIntegrationGoogleCalendarReadOne extends ServiceOptionsReadOne {}

export class ServiceOptionsUserIntegrationGoogleCalendarDeleteOne extends ServiceOptionsDeleteOne {}

@Injectable()
export class UserIntegrationGoogleCalendarService {
  createOne(options: ServiceOptionsUserIntegrationGoogleCalendarCreateOne) {
    console.log(options.user);
    console.log(options.dto);
    return 'This action adds a new user-integration-google-calendar record';
  }

  readMany(options: ServiceOptionsUserIntegrationGoogleCalendarReadMany) {
    console.log(options.user);
    console.log(options.dto);

    return {
      current: 1,
      total: 10,
      items: 10,
      results: [],
    };
  }

  readOne(options: ServiceOptionsUserIntegrationGoogleCalendarReadOne) {
    console.log(options.user);
    return `This action returns a #${options._id} user-integration-google-calendar record`;
  }

  deleteOne(options: ServiceOptionsUserIntegrationGoogleCalendarDeleteOne) {
    console.log(options.user);
    return `This action returns a #${options._id} user-integration-google-calendar record`;
  }
}
