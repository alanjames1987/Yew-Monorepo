import { Injectable } from '@nestjs/common';

import { InjectModel } from '@nestjs/mongoose';

import { FilterQuery, Model } from 'mongoose';

// system libs

import { Logger } from '../../debug/logger';

import {
  ServiceValuesCreateOne,
  ServiceValuesReadMany,
  ServiceValuesReadOne,
  ServiceValuesDeleteOne,
} from '../../dto/services';

// DTOs

// import { UserIntegrationGmailContentCreateOneBodyDTO } from './dto/create-one.dto';

import { UserIntegrationGmailContentReadManyQueryDTO } from './dto/read-many.dto';

// schemas

import { UserIntegrationGmailContentEntity } from '../user-integration-gmail-content/entities/user-integration-gmail-content.entity';

// service values
// these classes are for type hinting when passing in values to service functions

export class ServiceValuesUserIntegrationGmailContentCreateOne extends ServiceValuesCreateOne {
  // TODO: move this class definition to a DTO
  dto: {
    idToken: string;
    tokenType: string;
    scope: string;
    accessToken: string;
    refreshToken: string;
    expiresAt: number;
  };
}

export class ServiceValuesUserIntegrationGmailContentReadMany extends ServiceValuesReadMany {
  dto: UserIntegrationGmailContentReadManyQueryDTO;
}

export class ServiceValuesUserIntegrationGmailContentReadOne extends ServiceValuesReadOne {}

export class ServiceValuesUserIntegrationGmailContentDeleteOne extends ServiceValuesDeleteOne {}

@Injectable()
export class UserIntegrationGmailContentService {
  constructor(
    @InjectModel(UserIntegrationGmailContentEntity.name)
    private readonly userIntegrationGmailContentModel: Model<UserIntegrationGmailContentEntity>,
  ) {}

  async createOne(values: ServiceValuesUserIntegrationGmailContentCreateOne) {
    const record = new this.userIntegrationGmailContentModel({
      userId: values.user._id,
      idToken: values.dto.idToken,
      tokenType: values.dto.tokenType,
      scope: values.dto.scope,
      accessToken: values.dto.accessToken,
      refreshToken: values.dto.refreshToken,
      expiresAt: values.dto.expiresAt,
    });

    return record.save();
  }

  async readMany(values: ServiceValuesUserIntegrationGmailContentReadMany) {
    const query: FilterQuery<any> = values.dto.filterQuery;

    query.userId = values.user._id;

    const total = await this.userIntegrationGmailContentModel.countDocuments(
      values.dto.filterQuery,
    );

    const results = await this.userIntegrationGmailContentModel
      .find(values.dto.filterQuery)
      .sort(values.dto.sortQuery)
      .skip(values.dto.skip)
      .limit(values.dto.limit);

    return {
      total: total,
      results: results,
    };
  }

  async readOne(values: ServiceValuesUserIntegrationGmailContentReadOne) {
    const query: FilterQuery<any> = { _id: values._id };

    query.userId = values.user._id;

    const record = await this.userIntegrationGmailContentModel.findOne(query);

    // TODO: add security
    // TODO: throw error if record is not found

    return record;
  }

  async deleteOne(values: ServiceValuesUserIntegrationGmailContentDeleteOne) {
    Logger.log(values);
    return `This action returns a #${values._id} user-integration-gmail-content record`;
  }
}
