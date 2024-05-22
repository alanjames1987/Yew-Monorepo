// Mongoose

import { Document, Schema as MongooseSchema } from 'mongoose';
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import * as mongooseDelete from 'mongoose-delete';

// system libs

import {
  BaseSchema,
  ModelBaseSoftDelete,
} from '../../../database/mongoose-model';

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
}

export type SessionDocument = SessionEntity & Document;

export const SessionSchema = SchemaFactory.createForClass(SessionEntity);

// indexes

SessionSchema.index({ userId: 1 });

// plugins

SessionSchema.plugin(mongooseDelete, {
  overrideMethods: 'all',
  deletedAt: true,
});
