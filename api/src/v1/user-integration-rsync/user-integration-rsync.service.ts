import { Injectable } from '@nestjs/common';

// system libs

import {
  ServiceOptionsCreateOne,
  ServiceOptionsReadMany,
  ServiceOptionsReadOne,
  ServiceOptionsDeleteOne,
} from '../../dto/services';

// DTOs

import { UserIntegrationRsyncCreateOneBodyDTO } from './dto/create-one.dto';

import { UserIntegrationRsyncReadManyQueryDTO } from './dto/read-many.dto';

// service options

export class ServiceOptionsUserIntegrationRsyncCreateOne extends ServiceOptionsCreateOne {
  dto: UserIntegrationRsyncCreateOneBodyDTO;
}

export class ServiceOptionsUserIntegrationRsyncReadMany extends ServiceOptionsReadMany {
  dto: UserIntegrationRsyncReadManyQueryDTO;
}

export class ServiceOptionsUserIntegrationRsyncReadOne extends ServiceOptionsReadOne {}

export class ServiceOptionsUserIntegrationRsyncDeleteOne extends ServiceOptionsDeleteOne {}

@Injectable()
export class UserIntegrationRsyncService {
  createOne(options: ServiceOptionsUserIntegrationRsyncCreateOne) {
    return 'This action adds a new user-integration-rsync record';
  }

  readMany(options: ServiceOptionsUserIntegrationRsyncReadMany) {
    return {
      current: 1,
      total: 10,
      items: 10,
      results: [],
    };
  }

  readOne(options: ServiceOptionsUserIntegrationRsyncReadOne) {
    return `This action returns a #${options._id} user-integration-rsync record`;
  }

  deleteOne(options: ServiceOptionsUserIntegrationRsyncDeleteOne) {
    return `This action returns a #${options._id} user-integration-rsync record`;
  }
}
