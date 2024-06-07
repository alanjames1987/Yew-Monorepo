import { Injectable } from '@nestjs/common';

import { InjectModel } from '@nestjs/mongoose';

import { Model } from 'mongoose';

// system libs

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
    const record = new this.userModel(values.dto);

    // TODO: add error handling

    return record.save();
  }

  async readMany(values: ServiceValuesUserReadMany) {
    // TODO: add security

    const total = await this.userModel.countDocuments(values.dto.filterQuery);

    const results = await this.userModel
      .find(values.dto.filterQuery)
      .sort(values.dto.sortQuery)
      .skip(values.dto.skip)
      .limit(values.dto.limit);

    return {
      total: total,
      results: results,
    };
  }

  async readOne(values: ServiceValuesUserReadOne) {
    const record = await this.userModel.findById(values._id);

    // TODO: add security

    // TODO: throw error if record is not found

    return record;
  }

  async updateOne(values: ServiceValuesUserUpdateOne) {
    const record = await this.userModel.findById(values._id);

    // TODO: add security
    // TODO: determine if user can update record

    Object.assign(record, values.dto);

    const result = await record.save();

    return result;
  }

  async deleteOne(values: ServiceValuesUserDeleteOne) {
    const record = await this.userModel.findById(values._id);

    // TODO: add security
    // TODO: determine if user can delete record

    await record.delete();
  }
}
