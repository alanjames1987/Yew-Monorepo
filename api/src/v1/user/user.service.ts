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

import { UserCreateOneBodyDTO } from './dto/create-one.dto';

import { UserUpdateOneBodyDTO } from './dto/update-one.dto';

import { UserReadManyQueryDTO } from './dto/read-many.dto';

// service options

export class ServiceOptionsUserCreateOne extends ServiceOptionsCreateOne {
  dto: UserCreateOneBodyDTO;
}

export class ServiceOptionsUserReadMany extends ServiceOptionsReadMany {
  dto: UserReadManyQueryDTO;
}

export class ServiceOptionsUserReadOne extends ServiceOptionsReadOne {}

export class ServiceOptionsUserUpdateOne extends ServiceOptionsUpdateOne {
  dto: UserUpdateOneBodyDTO;
}

export class ServiceOptionsUserDeleteOne extends ServiceOptionsDeleteOne {}

@Injectable()
export class UserService {
  createOne(options: ServiceOptionsUserCreateOne) {
    return 'This action adds a new user record';
  }

  readMany(options: ServiceOptionsUserReadMany) {
    return {
      current: 1,
      total: 10,
      items: 10,
      results: [],
    };
  }

  readOne(options: ServiceOptionsUserReadOne) {
    return `This action returns a #${options._id} user record`;
  }

  updateOne(options: ServiceOptionsUserUpdateOne) {
    return `This action updates a #${options._id} user record`;
  }

  deleteOne(options: ServiceOptionsUserDeleteOne) {
    return `This action removes a #${options._id} user record`;
  }
}
