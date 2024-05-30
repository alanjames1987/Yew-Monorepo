import { Injectable } from '@nestjs/common';

// system libs

import {
  ServiceOptionsCreateOne,
  ServiceOptionsReadMany,
  ServiceOptionsReadOne,
  ServiceOptionsDeleteOne,
} from '../../dto/services';

// DTOs

import { ConversationCreateOneBodyDTO } from './dto/create-one.dto';

import { ConversationReadManyQueryDTO } from './dto/read-many.dto';

// service options

export class ServiceOptionsConversationCreateOne extends ServiceOptionsCreateOne {
  dto: ConversationCreateOneBodyDTO;
}

export class ServiceOptionsConversationReadMany extends ServiceOptionsReadMany {
  dto: ConversationReadManyQueryDTO;
}

export class ServiceOptionsConversationReadOne extends ServiceOptionsReadOne {}

export class ServiceOptionsConversationDeleteOne extends ServiceOptionsDeleteOne {}

@Injectable()
export class ConversationService {
  createOne(options: ServiceOptionsConversationCreateOne) {
    console.log(options);
    return 'This action adds a new user record';
  }

  async readMany(options: ServiceOptionsConversationReadMany): Promise<any> {
    console.log(options);
    return {
      current: 1,
      total: 10,
      items: 10,
      results: [],
    };
  }

  readOne(options: ServiceOptionsConversationReadOne) {
    return `This action returns a #${options._id} user record`;
  }

  deleteOne(options: ServiceOptionsConversationDeleteOne) {
    return `This action removes a #${options._id} user record`;
  }
}
