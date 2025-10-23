import { Injectable } from '@nestjs/common';

import { InjectModel } from '@nestjs/mongoose';

import { FilterQuery, Model } from 'mongoose';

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

import { UserEntity } from './entities/user.entity-mongo';

// service values
// these classes are for type hinting when passing in values to service functions

export class ServiceValuesUserCreateOne extends ServiceValuesCreateOne {
  dto: UserCreateOneBodyDTO;
}

export class ServiceValuesUserReadMany extends ServiceValuesReadMany {
  dto: UserReadManyQueryDTO;
}

export class ServiceValuesUserReadOne extends ServiceValuesReadOne {}

export class ServiceValuesUserReadOneMe {
  user: any;
}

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
    const query: FilterQuery<any> = values.dto.filterQuery;

    // TODO: add security

    const total = await this.userModel.countDocuments(query);

    const results = await this.userModel
      .find(query)
      .sort(values.dto.sortQuery)
      .skip(values.dto.skip)
      .limit(values.dto.limit);

    return {
      total: total,
      results: results,
    };
  }

  async readOne(values: ServiceValuesUserReadOne) {
    const query: FilterQuery<any> = { _id: values._id };

    // TODO: add security

    const record = await this.userModel.findOne(query);

    // TODO: throw error if record is not found

    return record;
  }

  async readOneMe(values: ServiceValuesUserReadOneMe) {
    return await this.userModel.findById(values.user._id);
  }

  async updateOne(values: ServiceValuesUserUpdateOne) {
    const query: FilterQuery<any> = { _id: values._id };

    // TODO: add security

    const record = await this.userModel.findOne(query);

    // TODO: determine if user can update record

    Object.assign(record, values.dto);

    const result = await record.save();

    return result;
  }

  async deleteOne(values: ServiceValuesUserDeleteOne) {
    const query: FilterQuery<any> = { _id: values._id };

    // TODO: add security

    const record = await this.userModel.findOne(query);

    // TODO: determine if user can delete record

    await record.delete();
  }
}
