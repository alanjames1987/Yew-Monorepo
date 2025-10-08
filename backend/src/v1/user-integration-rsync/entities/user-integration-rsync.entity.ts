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
    collection: 'user-integration-rsync',
  }),
)
export class UserIntegrationRsyncEntity extends ModelBaseSoftDelete {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    required: true,
  })
  public userId: MongooseSchema.Types.ObjectId;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    required: true,
  })
  public workspaceId: MongooseSchema.Types.ObjectId;

  // TODO: add fields
}

// document

export type UserIntegrationRsyncDocument =
  HydratedDocument<UserIntegrationRsyncEntity>;

// schema

export const UserIntegrationRsyncSchema = SchemaFactory.createForClass(
  UserIntegrationRsyncEntity,
);

// indexes

UserIntegrationRsyncSchema.index({ userId: 1 });
UserIntegrationRsyncSchema.index({ workspaceId: 1 });

// plugins

UserIntegrationRsyncSchema.plugin(mongooseDelete, {
  overrideMethods: 'all',
  deletedAt: true,
});
