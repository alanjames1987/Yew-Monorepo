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

import { WorkspaceCreateOneBodyDTO } from './dto/create-one.dto';

import { WorkspaceUpdateOneBodyDTO } from './dto/update-one.dto';

import { WorkspaceReadManyQueryDTO } from './dto/read-many.dto';

// service values
// these classes are for type hinting when passing in values to service functions

export class ServiceValuesWorkspaceCreateOne extends ServiceValuesCreateOne {
  dto: WorkspaceCreateOneBodyDTO;
}

export class ServiceValuesWorkspaceReadMany extends ServiceValuesReadMany {
  dto: WorkspaceReadManyQueryDTO;
}

export class ServiceValuesWorkspaceReadOne extends ServiceValuesReadOne {}

export class ServiceValuesWorkspaceUpdateOne extends ServiceValuesUpdateOne {
  dto: WorkspaceUpdateOneBodyDTO;
}

export class ServiceValuesWorkspaceDeleteOne extends ServiceValuesDeleteOne {}

@Injectable()
export class WorkspaceService {
  createOne(values: ServiceValuesWorkspaceCreateOne) {
    Logger.log(values);
    return 'This action adds a new workspace record';
  }

  readMany(values: ServiceValuesWorkspaceReadMany) {
    Logger.log(values);
    return {
      current: 1,
      total: 10,
      items: 10,
      results: [],
    };
  }

  readOne(values: ServiceValuesWorkspaceReadOne) {
    Logger.log(values);
    return `This action returns a #${values._id} workspace record`;
  }

  updateOne(values: ServiceValuesWorkspaceUpdateOne) {
    Logger.log(values);
    return `This action updates a #${values._id} workspace record`;
  }

  deleteOne(values: ServiceValuesWorkspaceDeleteOne) {
    Logger.log(values);
    return `This action removes a #${values._id} workspace record`;
  }
}
