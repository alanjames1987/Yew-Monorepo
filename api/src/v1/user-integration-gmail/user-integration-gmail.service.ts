import { Injectable } from '@nestjs/common';

import { InjectModel } from '@nestjs/mongoose';

import { Model, Types } from 'mongoose';

// system libs

import { Logger } from '../../debug/logger';

import {
  ServiceValuesCreateOne,
  ServiceValuesReadMany,
  ServiceValuesReadOne,
  ServiceValuesDeleteOne,
} from '../../dto/services';

// DTOs

// import { UserIntegrationGmailCreateOneBodyDTO } from './dto/create-one.dto';

import { UserIntegrationGmailReadManyQueryDTO } from './dto/read-many.dto';

// schemas

import { UserIntegrationGmailEntity } from '../user-integration-gmail/entities/user-integration-gmail.entity';

// service values
// these classes are for type hinting when passing in values to service functions

export class ServiceValuesUserIntegrationGmailCreateOne extends ServiceValuesCreateOne {
  // TODO: move this class definition to a DTO
  dto: {
    idToken: string;
    tokenType: string;
    scope: string;
    accessToken: string;
    // refreshToken: string;
    expiresAt: number;
  };
}

export class ServiceValuesUserIntegrationGmailReadMany extends ServiceValuesReadMany {
  dto: UserIntegrationGmailReadManyQueryDTO;
}

export class ServiceValuesUserIntegrationGmailReadOne extends ServiceValuesReadOne {}

export class ServiceValuesUserIntegrationGmailDeleteOne extends ServiceValuesDeleteOne {}

@Injectable()
export class UserIntegrationGmailService {
  constructor(
    @InjectModel(UserIntegrationGmailEntity.name)
    private readonly userIntegrationGmailModel: Model<UserIntegrationGmailEntity>,
  ) {}

  createOne(values: ServiceValuesUserIntegrationGmailCreateOne) {
    const tempUserId = new Types.ObjectId();

    const record = new this.userIntegrationGmailModel({
      // userId: values.user._id,
      userId: tempUserId,
      idToken: values.dto.idToken,
      tokenType: values.dto.tokenType,
      scope: values.dto.scope,
      accessToken: values.dto.accessToken,
      // refreshToken: values.dto.refreshToken,
      expiresAt: values.dto.expiresAt,
    });

    return record.save();
  }

  readMany(values: ServiceValuesUserIntegrationGmailReadMany) {
    Logger.log(values);
    return {
      total: 10,
      results: [],
    };
  }

  readOne(values: ServiceValuesUserIntegrationGmailReadOne) {
    Logger.log(values);
    return `This action returns a #${values._id} user-integration-gmail record`;
  }

  deleteOne(values: ServiceValuesUserIntegrationGmailDeleteOne) {
    Logger.log(values);
    return `This action returns a #${values._id} user-integration-gmail record`;
  }
}
