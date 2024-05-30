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

import { UserWorkspaceCreateOneBodyDTO } from './dto/create-one.dto';

import { UserWorkspaceUpdateOneBodyDTO } from './dto/update-one.dto';

import { UserWorkspaceReadManyQueryDTO } from './dto/read-many.dto';

// service options

export class ServiceOptionsUserWorkspaceCreateOne extends ServiceOptionsCreateOne {
  dto: UserWorkspaceCreateOneBodyDTO;
}

export class ServiceOptionsUserWorkspaceReadMany extends ServiceOptionsReadMany {
  dto: UserWorkspaceReadManyQueryDTO;
}

export class ServiceOptionsUserWorkspaceReadOne extends ServiceOptionsReadOne {}

export class ServiceOptionsUserWorkspaceUpdateOne extends ServiceOptionsUpdateOne {
  dto: UserWorkspaceUpdateOneBodyDTO;
}

export class ServiceOptionsUserWorkspaceDeleteOne extends ServiceOptionsDeleteOne {}

@Injectable()
export class UserWorkspaceService {
  createOne(options: ServiceOptionsUserWorkspaceCreateOne) {
    console.log(options);
    return 'This action adds a new userWorkspace record';
  }

  readMany(options: ServiceOptionsUserWorkspaceReadMany) {
    console.log(options);
    return {
      current: 1,
      total: 10,
      items: 10,
      results: [],
    };
  }

  readOne(options: ServiceOptionsUserWorkspaceReadOne) {
    return `This action returns a #${options._id} userWorkspace record`;
  }

  updateOne(options: ServiceOptionsUserWorkspaceUpdateOne) {
    return `This action updates a #${options._id} userWorkspace record`;
  }

  deleteOne(options: ServiceOptionsUserWorkspaceDeleteOne) {
    return `This action removes a #${options._id} userWorkspace record`;
  }
}
