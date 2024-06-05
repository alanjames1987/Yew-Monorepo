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

import { SessionCreateOneBodyDTO } from './dto/create-one.dto';

import { SessionReadManyQueryDTO } from './dto/read-many.dto';

// service values
// these classes are for type hinting when passing in values to service functions

export class ServiceValuesSessionCreateOne extends ServiceValuesCreateOne {
  dto: SessionCreateOneBodyDTO;
}

export class ServiceValuesSessionReadMany extends ServiceValuesReadMany {
  dto: SessionReadManyQueryDTO;
}

export class ServiceValuesSessionReadOne extends ServiceValuesReadOne {}

export class ServiceValuesSessionDeleteOne extends ServiceValuesDeleteOne {}

@Injectable()
export class SessionService {
  createOne(values: ServiceValuesSessionCreateOne) {
    Logger.log(values);
    return 'This action adds a new user record';
  }

  async readMany(values: ServiceValuesSessionReadMany): Promise<any> {
    Logger.log(values);
    return {
      current: 1,
      total: 10,
      items: 10,
      results: [],
    };
  }

  readOne(values: ServiceValuesSessionReadOne) {
    Logger.log(values);
    return `This action returns a #${values._id} user record`;
  }

  deleteOne(values: ServiceValuesSessionDeleteOne) {
    Logger.log(values);
    return `This action removes a #${values._id} user record`;
  }
}
