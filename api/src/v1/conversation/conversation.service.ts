import { Injectable } from '@nestjs/common';

// system libs

import {
  ServiceValuesCreateOne,
  ServiceValuesReadMany,
  ServiceValuesReadOne,
  ServiceValuesDeleteOne,
} from '../../dto/services';

// DTOs

import { ConversationCreateOneBodyDTO } from './dto/create-one.dto';

import { ConversationReadManyQueryDTO } from './dto/read-many.dto';

// service values
// these classes are for type hinting when passing in values to service functions

export class ServiceValuesConversationCreateOne extends ServiceValuesCreateOne {
  dto: ConversationCreateOneBodyDTO;
}

export class ServiceValuesConversationReadMany extends ServiceValuesReadMany {
  dto: ConversationReadManyQueryDTO;
}

export class ServiceValuesConversationReadOne extends ServiceValuesReadOne {}

export class ServiceValuesConversationDeleteOne extends ServiceValuesDeleteOne {}

@Injectable()
export class ConversationService {
  createOne(values: ServiceValuesConversationCreateOne) {
    console.log(values);
    return 'This action adds a new user record';
  }

  async readMany(values: ServiceValuesConversationReadMany): Promise<any> {
    console.log(values);
    return {
      current: 1,
      total: 10,
      items: 10,
      results: [],
    };
  }

  readOne(values: ServiceValuesConversationReadOne) {
    return `This action returns a #${values._id} user record`;
  }

  deleteOne(values: ServiceValuesConversationDeleteOne) {
    return `This action removes a #${values._id} user record`;
  }
}
