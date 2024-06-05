import { Injectable } from '@nestjs/common';

// system libs

import { Logger } from '../../debug/logger';

import {
  ServiceValuesCreateOne,
  ServiceValuesReadMany,
  ServiceValuesReadOne,
  ServiceValuesDeleteOne,
} from '../../dto/services';

// DTOs

import { ConversationMessageCreateOneBodyDTO } from './dto/create-one.dto';

import { ConversationMessageReadManyQueryDTO } from './dto/read-many.dto';

// service values
// these classes are for type hinting when passing in values to service functions

export class ServiceValuesConversationMessageCreateOne extends ServiceValuesCreateOne {
  dto: ConversationMessageCreateOneBodyDTO;
}

export class ServiceValuesConversationMessageReadMany extends ServiceValuesReadMany {
  dto: ConversationMessageReadManyQueryDTO;
}

export class ServiceValuesConversationMessageReadOne extends ServiceValuesReadOne {}

export class ServiceValuesConversationMessageDeleteOne extends ServiceValuesDeleteOne {}

@Injectable()
export class ConversationMessageService {
  createOne(values: ServiceValuesConversationMessageCreateOne) {
    Logger.log(values);

    // if the conversationMessage was created by the user

    // store the message in the database

    // collect the RAG information of the workspace

    // collect the RAG information of the conversation

    // send the RAG information to the selected agent as an async event

    return 'This action adds a new user record';
  }

  async readMany(
    values: ServiceValuesConversationMessageReadMany,
  ): Promise<any> {
    Logger.log(values);
    return {
      current: 1,
      total: 10,
      items: 10,
      results: [],
    };
  }

  readOne(values: ServiceValuesConversationMessageReadOne) {
    Logger.log(values);
    return `This action returns a #${values._id} user record`;
  }

  deleteOne(values: ServiceValuesConversationMessageDeleteOne) {
    Logger.log(values);
    return `This action removes a #${values._id} user record`;
  }
}
