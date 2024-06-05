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

import { UserIntegrationSFTPCreateOneBodyDTO } from './dto/create-one.dto';

import { UserIntegrationSFTPReadManyQueryDTO } from './dto/read-many.dto';

// service values
// these classes are for type hinting when passing in values to service functions

export class ServiceValuesUserIntegrationSFTPCreateOne extends ServiceValuesCreateOne {
  dto: UserIntegrationSFTPCreateOneBodyDTO;
}

export class ServiceValuesUserIntegrationSFTPReadMany extends ServiceValuesReadMany {
  dto: UserIntegrationSFTPReadManyQueryDTO;
}

export class ServiceValuesUserIntegrationSFTPReadOne extends ServiceValuesReadOne {}

export class ServiceValuesUserIntegrationSFTPDeleteOne extends ServiceValuesDeleteOne {}

@Injectable()
export class UserIntegrationSFTPService {
  createOne(values: ServiceValuesUserIntegrationSFTPCreateOne) {
    Logger.log(values);
    return 'This action adds a new user-integration-sftp record';
  }

  readMany(values: ServiceValuesUserIntegrationSFTPReadMany) {
    Logger.log(values);
    return {
      current: 1,
      total: 10,
      items: 10,
      results: [],
    };
  }

  readOne(values: ServiceValuesUserIntegrationSFTPReadOne) {
    Logger.log(values);
    return `This action returns a #${values._id} user-integration-sftp record`;
  }

  deleteOne(values: ServiceValuesUserIntegrationSFTPDeleteOne) {
    Logger.log(values);
    return `This action returns a #${values._id} user-integration-sftp record`;
  }
}
