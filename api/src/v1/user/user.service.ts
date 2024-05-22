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
    console.log(options.user);
    console.log(options.dto);
    return 'This action adds a new user record';
  }

  readMany(options: ServiceOptionsUserReadMany) {
    console.log(options.user);
    console.log(options.dto);

    return {
      current: 1,
      total: 10,
      items: 10,
      results: [],
    };
  }

  readOne(options: ServiceOptionsUserReadOne) {
    console.log(options.user);
    return `This action returns a #${options._id} user record`;
  }

  updateOne(options: ServiceOptionsUserUpdateOne) {
    console.log(options.user);
    return `This action updates a #${options._id} user record`;
  }

  deleteOne(options: ServiceOptionsUserDeleteOne) {
    console.log(options.user);
    return `This action removes a #${options._id} user record`;
  }
}
