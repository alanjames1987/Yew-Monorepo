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
    console.log(options.user);
    console.log(options.dto);
    return 'This action adds a new user-integration-rsync record';
  }

  readMany(options: ServiceOptionsUserIntegrationRsyncReadMany) {
    console.log(options.user);
    console.log(options.dto);

    return {
      current: 1,
      total: 10,
      items: 10,
      results: [],
    };
  }

  readOne(options: ServiceOptionsUserIntegrationRsyncReadOne) {
    console.log(options.user);
    return `This action returns a #${options._id} user-integration-rsync record`;
  }

  deleteOne(options: ServiceOptionsUserIntegrationRsyncDeleteOne) {
    console.log(options.user);
    return `This action returns a #${options._id} user-integration-rsync record`;
  }
}
