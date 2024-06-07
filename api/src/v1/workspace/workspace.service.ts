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

  readMany(values: ServiceValuesWorkspaceReadMany) {
    Logger.log(values);
    return {
      total: 10,
      results: [],
    };
  }

  readOne(values: ServiceValuesWorkspaceReadOne) {
    Logger.log(values);
    return `This action returns a #${values._id} workspace record`;
  }

  updateOne(values: ServiceValuesWorkspaceUpdateOne) {
    Logger.log(values);
    return `This action updates a #${values._id} workspace record`;
  }

  deleteOne(values: ServiceValuesWorkspaceDeleteOne) {
    Logger.log(values);
    return `This action removes a #${values._id} workspace record`;
  }
}
