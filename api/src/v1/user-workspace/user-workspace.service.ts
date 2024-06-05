import { Injectable } from '@nestjs/common';

// system libs

import { Logger } from '../../debug/logger';

import {
  ServiceValuesCreateOne,
  ServiceValuesReadMany,
  ServiceValuesReadOne,
  ServiceValuesUpdateOne,
  ServiceValuesDeleteOne,
} from '../../dto/services';

// DTOs

import { UserWorkspaceCreateOneBodyDTO } from './dto/create-one.dto';

import { UserWorkspaceUpdateOneBodyDTO } from './dto/update-one.dto';

import { UserWorkspaceReadManyQueryDTO } from './dto/read-many.dto';

// service values
// these classes are for type hinting when passing in values to service functions

export class ServiceValuesUserWorkspaceCreateOne extends ServiceValuesCreateOne {
  dto: UserWorkspaceCreateOneBodyDTO;
}

export class ServiceValuesUserWorkspaceReadMany extends ServiceValuesReadMany {
  dto: UserWorkspaceReadManyQueryDTO;
}

export class ServiceValuesUserWorkspaceReadOne extends ServiceValuesReadOne {}

export class ServiceValuesUserWorkspaceUpdateOne extends ServiceValuesUpdateOne {
  dto: UserWorkspaceUpdateOneBodyDTO;
}

export class ServiceValuesUserWorkspaceDeleteOne extends ServiceValuesDeleteOne {}

@Injectable()
export class UserWorkspaceService {
  createOne(values: ServiceValuesUserWorkspaceCreateOne) {
    Logger.log(values);
    return 'This action adds a new userWorkspace record';
  }

  readMany(values: ServiceValuesUserWorkspaceReadMany) {
    Logger.log(values);
    return {
      current: 1,
      total: 10,
      items: 10,
      results: [],
    };
  }

  readOne(values: ServiceValuesUserWorkspaceReadOne) {
    Logger.log(values);
    return `This action returns a #${values._id} userWorkspace record`;
  }

  updateOne(values: ServiceValuesUserWorkspaceUpdateOne) {
    Logger.log(values);
    return `This action updates a #${values._id} userWorkspace record`;
  }

  deleteOne(values: ServiceValuesUserWorkspaceDeleteOne) {
    Logger.log(values);
    return `This action removes a #${values._id} userWorkspace record`;
  }
}
