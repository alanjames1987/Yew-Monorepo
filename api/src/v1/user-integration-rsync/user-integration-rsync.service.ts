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

import { UserIntegrationRsyncCreateOneBodyDTO } from './dto/create-one.dto';

import { UserIntegrationRsyncReadManyQueryDTO } from './dto/read-many.dto';

// service values
// these classes are for type hinting when passing in values to service functions

export class ServiceValuesUserIntegrationRsyncCreateOne extends ServiceValuesCreateOne {
  dto: UserIntegrationRsyncCreateOneBodyDTO;
}

export class ServiceValuesUserIntegrationRsyncReadMany extends ServiceValuesReadMany {
  dto: UserIntegrationRsyncReadManyQueryDTO;
}

export class ServiceValuesUserIntegrationRsyncReadOne extends ServiceValuesReadOne {}

export class ServiceValuesUserIntegrationRsyncDeleteOne extends ServiceValuesDeleteOne {}

@Injectable()
export class UserIntegrationRsyncService {
  createOne(values: ServiceValuesUserIntegrationRsyncCreateOne) {
    Logger.log(values);
    return 'This action adds a new user-integration-rsync record';
  }

  readMany(values: ServiceValuesUserIntegrationRsyncReadMany) {
    Logger.log(values);
    return {
      current: 1,
      total: 10,
      items: 10,
      results: [],
    };
  }

  readOne(values: ServiceValuesUserIntegrationRsyncReadOne) {
    Logger.log(values);
    return `This action returns a #${values._id} user-integration-rsync record`;
  }

  deleteOne(values: ServiceValuesUserIntegrationRsyncDeleteOne) {
    Logger.log(values);
    return `This action returns a #${values._id} user-integration-rsync record`;
  }
}
