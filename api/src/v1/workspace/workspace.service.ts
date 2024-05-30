import { Injectable } from '@nestjs/common';

// system libs

import {
  ServiceOptionsCreateOne,
  ServiceOptionsReadMany,
  ServiceOptionsReadOne,
  ServiceOptionsUpdateOne,
  ServiceOptionsDeleteOne,
} from '../../dto/services';

// DTOs

import { WorkspaceCreateOneBodyDTO } from './dto/create-one.dto';

import { WorkspaceUpdateOneBodyDTO } from './dto/update-one.dto';

import { WorkspaceReadManyQueryDTO } from './dto/read-many.dto';

// service options

export class ServiceOptionsWorkspaceCreateOne extends ServiceOptionsCreateOne {
  dto: WorkspaceCreateOneBodyDTO;
}

export class ServiceOptionsWorkspaceReadMany extends ServiceOptionsReadMany {
  dto: WorkspaceReadManyQueryDTO;
}

export class ServiceOptionsWorkspaceReadOne extends ServiceOptionsReadOne {}

export class ServiceOptionsWorkspaceUpdateOne extends ServiceOptionsUpdateOne {
  dto: WorkspaceUpdateOneBodyDTO;
}

export class ServiceOptionsWorkspaceDeleteOne extends ServiceOptionsDeleteOne {}

@Injectable()
export class WorkspaceService {
  createOne(options: ServiceOptionsWorkspaceCreateOne) {
    console.log(options);
    return 'This action adds a new workspace record';
  }

  readMany(options: ServiceOptionsWorkspaceReadMany) {
    console.log(options);
    return {
      current: 1,
      total: 10,
      items: 10,
      results: [],
    };
  }

  readOne(options: ServiceOptionsWorkspaceReadOne) {
    return `This action returns a #${options._id} workspace record`;
  }

  updateOne(options: ServiceOptionsWorkspaceUpdateOne) {
    return `This action updates a #${options._id} workspace record`;
  }

  deleteOne(options: ServiceOptionsWorkspaceDeleteOne) {
    return `This action removes a #${options._id} workspace record`;
  }
}
