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
    collection: 'user-integration-sftp',
  }),
)
export class UserIntegrationSFTPEntity extends ModelBaseSoftDelete {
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

export type UserIntegrationSFTPDocument =
  HydratedDocument<UserIntegrationSFTPEntity>;

// schema

export const UserIntegrationSFTPSchema = SchemaFactory.createForClass(
  UserIntegrationSFTPEntity,
);

// indexes

UserIntegrationSFTPSchema.index({ userId: 1 });
UserIntegrationSFTPSchema.index({ workspaceId: 1 });

// plugins

UserIntegrationSFTPSchema.plugin(mongooseDelete, {
  overrideMethods: 'all',
  deletedAt: true,
});
