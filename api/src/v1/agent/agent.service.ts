import { Injectable } from '@nestjs/common';

// system libs

import {
  ServiceValuesCreateOne,
  ServiceValuesReadMany,
  ServiceValuesReadOne,
  ServiceValuesDeleteOne,
} from '../../dto/services';

// DTOs

import { AgentCreateOneBodyDTO } from './dto/create-one.dto';

import { AgentReadManyQueryDTO } from './dto/read-many.dto';

// service values
// these classes are for type hinting when passing in values to service functions

export class ServiceValuesAgentCreateOne extends ServiceValuesCreateOne {
  dto: AgentCreateOneBodyDTO;
}

export class ServiceValuesAgentReadMany extends ServiceValuesReadMany {
  dto: AgentReadManyQueryDTO;
}

export class ServiceValuesAgentReadOne extends ServiceValuesReadOne {}

export class ServiceValuesAgentDeleteOne extends ServiceValuesDeleteOne {}

@Injectable()
export class AgentService {
  createOne(values: ServiceValuesAgentCreateOne) {
    console.log(values);
    return 'This action adds a new user record';
  }

  async readMany(values: ServiceValuesAgentReadMany): Promise<any> {
    console.log(values);
    return {
      current: 1,
      total: 10,
      items: 10,
      results: [],
    };
  }

  readOne(values: ServiceValuesAgentReadOne) {
    return `This action returns a #${values._id} user record`;
  }

  deleteOne(values: ServiceValuesAgentDeleteOne) {
    return `This action removes a #${values._id} user record`;
  }
}
