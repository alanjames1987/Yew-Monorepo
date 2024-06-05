import { Injectable } from '@nestjs/common';

import { Model } from 'mongoose';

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

import { UserCreateOneBodyDTO } from './dto/create-one.dto';

import { UserUpdateOneBodyDTO } from './dto/update-one.dto';

import { UserReadManyQueryDTO } from './dto/read-many.dto';

// schemas

import { UserEntity } from './entities/user.entity';
import { InjectModel } from '@nestjs/mongoose';

// service values
// these classes are for type hinting when passing in values to service functions

export class ServiceValuesUserCreateOne extends ServiceValuesCreateOne {
  dto: UserCreateOneBodyDTO;
}

export class ServiceValuesUserReadMany extends ServiceValuesReadMany {
  dto: UserReadManyQueryDTO;
}

export class ServiceValuesUserReadOne extends ServiceValuesReadOne {}

export class ServiceValuesUserUpdateOne extends ServiceValuesUpdateOne {
  dto: UserUpdateOneBodyDTO;
}

export class ServiceValuesUserDeleteOne extends ServiceValuesDeleteOne {}

@Injectable()
export class UserService {
  constructor(
    @InjectModel(UserEntity.name)
    private readonly userModel: Model<UserEntity>,
  ) {}

  createOne(values: ServiceValuesUserCreateOne) {
    Logger.log(values);
    const user = new this.userModel(values.dto);
    return user.save();
    // return 'This action adds a new user record';
  }

  readMany(values: ServiceValuesUserReadMany) {
    Logger.log(values);
    return {
      current: 1,
      total: 10,
      items: 10,
      results: [],
    };
  }

  readOne(values: ServiceValuesUserReadOne) {
    Logger.log(values);
    return `This action returns a #${values._id} user record`;
  }

  updateOne(values: ServiceValuesUserUpdateOne) {
    Logger.log(values);
    return `This action updates a #${values._id} user record`;
  }

  deleteOne(values: ServiceValuesUserDeleteOne) {
    Logger.log(values);
    return `This action removes a #${values._id} user record`;
  }
}
