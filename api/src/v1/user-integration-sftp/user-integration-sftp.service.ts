import { Injectable } from '@nestjs/common';

// system libs

import {
  ServiceOptionsCreateOne,
  ServiceOptionsReadMany,
  ServiceOptionsReadOne,
  ServiceOptionsDeleteOne,
} from '../../dto/services';

// DTOs

import { UserIntegrationSFTPCreateOneBodyDTO } from './dto/create-one.dto';

import { UserIntegrationSFTPReadManyQueryDTO } from './dto/read-many.dto';

// service options

export class ServiceOptionsUserIntegrationSFTPCreateOne extends ServiceOptionsCreateOne {
  dto: UserIntegrationSFTPCreateOneBodyDTO;
}

export class ServiceOptionsUserIntegrationSFTPReadMany extends ServiceOptionsReadMany {
  dto: UserIntegrationSFTPReadManyQueryDTO;
}

export class ServiceOptionsUserIntegrationSFTPReadOne extends ServiceOptionsReadOne {}

export class ServiceOptionsUserIntegrationSFTPDeleteOne extends ServiceOptionsDeleteOne {}

@Injectable()
export class UserIntegrationSFTPService {
  createOne(options: ServiceOptionsUserIntegrationSFTPCreateOne) {
    console.log(options.user);
    console.log(options.dto);
    return 'This action adds a new user-integration-sftp record';
  }

  readMany(options: ServiceOptionsUserIntegrationSFTPReadMany) {
    console.log(options.user);
    console.log(options.dto);

    return {
      current: 1,
      total: 10,
      items: 10,
      results: [],
    };
  }

  readOne(options: ServiceOptionsUserIntegrationSFTPReadOne) {
    console.log(options.user);
    return `This action returns a #${options._id} user-integration-sftp record`;
  }

  deleteOne(options: ServiceOptionsUserIntegrationSFTPDeleteOne) {
    console.log(options.user);
    return `This action returns a #${options._id} user-integration-sftp record`;
  }
}
