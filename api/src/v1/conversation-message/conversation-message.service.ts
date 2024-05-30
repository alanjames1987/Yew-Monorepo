import { Injectable } from '@nestjs/common';

// system libs

import {
  ServiceOptionsCreateOne,
  ServiceOptionsReadMany,
  ServiceOptionsReadOne,
  ServiceOptionsDeleteOne,
} from '../../dto/services';

// DTOs

import { ConversationMessageCreateOneBodyDTO } from './dto/create-one.dto';

import { ConversationMessageReadManyQueryDTO } from './dto/read-many.dto';

// service options

export class ServiceOptionsConversationMessageCreateOne extends ServiceOptionsCreateOne {
  dto: ConversationMessageCreateOneBodyDTO;
}

export class ServiceOptionsConversationMessageReadMany extends ServiceOptionsReadMany {
  dto: ConversationMessageReadManyQueryDTO;
}

export class ServiceOptionsConversationMessageReadOne extends ServiceOptionsReadOne {}

export class ServiceOptionsConversationMessageDeleteOne extends ServiceOptionsDeleteOne {}

@Injectable()
export class ConversationMessageService {
  createOne(options: ServiceOptionsConversationMessageCreateOne) {
    console.log(options);

    // if the conversationMessage was created by the user

    // store the message in the database

    // collect the RAG information of the conversation
    // collect the RAG information of the workspace
    // send the RAG information to the selected agent as an async event

    return 'This action adds a new user record';
  }

  async readMany(
    options: ServiceOptionsConversationMessageReadMany,
  ): Promise<any> {
    console.log(options);
    return {
      current: 1,
      total: 10,
      items: 10,
      results: [],
    };
  }

  readOne(options: ServiceOptionsConversationMessageReadOne) {
    return `This action returns a #${options._id} user record`;
  }

  deleteOne(options: ServiceOptionsConversationMessageDeleteOne) {
    return `This action removes a #${options._id} user record`;
  }
}
