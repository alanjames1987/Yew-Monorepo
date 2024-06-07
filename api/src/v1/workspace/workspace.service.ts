import { Injectable } from '@nestjs/common';

import { InjectModel } from '@nestjs/mongoose';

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

import { WorkspaceCreateOneBodyDTO } from './dto/create-one.dto';

import { WorkspaceUpdateOneBodyDTO } from './dto/update-one.dto';

import { WorkspaceReadManyQueryDTO } from './dto/read-many.dto';

// schemas

import { WorkspaceEntity } from './entities/workspace.entity';

// service values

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
  constructor(
    @InjectModel(WorkspaceEntity.name)
    private readonly workspaceModel: Model<WorkspaceEntity>,
  ) {}

  createOne(values: ServiceValuesWorkspaceCreateOne) {
    const record = new this.workspaceModel(values.dto);

    // TODO: add error handling

    record.userId = values.user._id;

    return record.save();
  }

  async readMany(values: ServiceValuesWorkspaceReadMany) {
    // TODO: add security

    const total = await this.workspaceModel.countDocuments(
      values.dto.filterQuery,
    );

    const results = await this.workspaceModel
      .find(values.dto.filterQuery)
      .sort(values.dto.sortQuery)
      .skip(values.dto.skip)
      .limit(values.dto.limit);

    return {
      total: total,
      results: results,
    };
  }

  async readOne(values: ServiceValuesWorkspaceReadOne) {
    const record = await this.workspaceModel.findById(values._id);

    // TODO: add security
    // TODO: throw error if record is not found

    return record;
  }

  async updateOne(values: ServiceValuesWorkspaceUpdateOne) {
    const record = await this.workspaceModel.findById(values._id);

    // TODO: add security
    // TODO: determine if user can update record

    Object.assign(record, values.dto);

    const result = await record.save();

    return result;
  }

  async deleteOne(values: ServiceValuesWorkspaceDeleteOne) {
    const record = await this.workspaceModel.findById(values._id);

    // TODO: add security
    // TODO: determine if user can delete record

    await record.delete();
  }
}
