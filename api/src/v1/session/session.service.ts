import { Injectable } from '@nestjs/common';

// system libs

import {
  ServiceOptionsCreateOne,
  ServiceOptionsReadMany,
  ServiceOptionsReadOne,
  ServiceOptionsDeleteOne,
} from '../../dto/services';

// DTOs

import { SessionCreateOneBodyDTO } from './dto/create-one.dto';

import { SessionReadManyQueryDTO } from './dto/read-many.dto';

// service options

export class ServiceOptionsSessionCreateOne extends ServiceOptionsCreateOne {
  dto: SessionCreateOneBodyDTO;
}

export class ServiceOptionsSessionReadMany extends ServiceOptionsReadMany {
  dto: SessionReadManyQueryDTO;
}

export class ServiceOptionsSessionReadOne extends ServiceOptionsReadOne {}

export class ServiceOptionsSessionDeleteOne extends ServiceOptionsDeleteOne {}

@Injectable()
export class SessionService {
  createOne(options: ServiceOptionsSessionCreateOne) {
    console.log(options.user);
    console.log(options.dto);
    return 'This action adds a new user record';
  }

  async readMany(options: ServiceOptionsSessionReadMany): Promise<any> {
    console.log(options.user);
    console.log(options.dto);

    return {
      current: 1,
      total: 10,
      items: 10,
      results: [],
    };
  }

  readOne(options: ServiceOptionsSessionReadOne) {
    console.log(options.user);
    return `This action returns a #${options._id} user record`;
  }

  deleteOne(options: ServiceOptionsSessionDeleteOne) {
    console.log(options.user);
    return `This action removes a #${options._id} user record`;
  }
}
