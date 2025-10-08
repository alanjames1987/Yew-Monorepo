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
    collection: 'session',
  }),
)
export class SessionEntity extends ModelBaseSoftDelete {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    required: true,
  })
  public userId: MongooseSchema.Types.ObjectId;

  // this is not a foreign key within Mongo
  // this points to a key in Redis
  @Prop({
    type: String,
    default: '',
  })
  public sessionId: string;

  // TODO: add other fields like IP address, browser, os, etc.
}

// document

export type SessionDocument = HydratedDocument<SessionEntity>;

// schema

export const SessionSchema = SchemaFactory.createForClass(SessionEntity);

// indexes

SessionSchema.index({ userId: 1 });

// plugins

SessionSchema.plugin(mongooseDelete, {
  overrideMethods: 'all',
  deletedAt: true,
});
