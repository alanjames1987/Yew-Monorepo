import { Injectable } from '@nestjs/common';

// system libs

import {
  ServiceOptionsCreateOne,
  ServiceOptionsReadMany,
  ServiceOptionsReadOne,
  ServiceOptionsDeleteOne,
} from '../../dto/services';

// DTOs

import { AgentCreateOneBodyDTO } from './dto/create-one.dto';

import { AgentReadManyQueryDTO } from './dto/read-many.dto';

// service options

export class ServiceOptionsAgentCreateOne extends ServiceOptionsCreateOne {
  dto: AgentCreateOneBodyDTO;
}

export class ServiceOptionsAgentReadMany extends ServiceOptionsReadMany {
  dto: AgentReadManyQueryDTO;
}

export class ServiceOptionsAgentReadOne extends ServiceOptionsReadOne {}

export class ServiceOptionsAgentDeleteOne extends ServiceOptionsDeleteOne {}

@Injectable()
export class AgentService {
  createOne(options: ServiceOptionsAgentCreateOne) {
    console.log(options);
    return 'This action adds a new user record';
  }

  async readMany(options: ServiceOptionsAgentReadMany): Promise<any> {
    console.log(options);
    return {
      current: 1,
      total: 10,
      items: 10,
      results: [],
    };
  }

  readOne(options: ServiceOptionsAgentReadOne) {
    return `This action returns a #${options._id} user record`;
  }

  deleteOne(options: ServiceOptionsAgentDeleteOne) {
    return `This action removes a #${options._id} user record`;
  }
}
