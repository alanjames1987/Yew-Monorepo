import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

import { HydratedDocument, Schema as MongooseSchema } from 'mongoose';

import { default as mongooseDelete } from 'mongoose-delete';

// system libs

import {
  BaseSchema,
  ModelBaseSoftDelete,
} from '../../../database/mongoose-model';

// entity

@Schema(
  new BaseSchema({
    collection: 'conversation',
  }),
)
export class ConversationEntity extends ModelBaseSoftDelete {
  // this will be set to the user initiated the conversation
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    required: true,
  })
  public userId: MongooseSchema.Types.ObjectId;

  // this will be the agent that was selected when initiating the conversation
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    required: true,
  })
  public agentId: MongooseSchema.Types.ObjectId;

  // this is the workspace the conversation is part of
  // an agent can only have conversations for data within a workspace
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    default: null,
  })
  public workspaceId: MongooseSchema.Types.ObjectId;
}

// document

export type ConversationDocument = HydratedDocument<ConversationEntity>;

// schema

export const ConversationSchema =
  SchemaFactory.createForClass(ConversationEntity);

// indexes

ConversationSchema.index({ userId: 1 });
ConversationSchema.index({ agentId: 1 });
ConversationSchema.index({ workspaceId: 1 });

// plugins

ConversationSchema.plugin(mongooseDelete, {
  overrideMethods: 'all',
  deletedAt: true,
});
