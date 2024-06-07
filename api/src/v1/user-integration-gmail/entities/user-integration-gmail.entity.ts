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
    collection: 'user-integration-gmail',
  }),
)
export class UserIntegrationGmailEntity extends ModelBaseSoftDelete {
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

  @Prop({
    required: true,
  })
  public accessToken: string;

  @Prop({
    required: true,
  })
  public refreshToken: string;
}

// document

export type UserIntegrationGmailDocument =
  HydratedDocument<UserIntegrationGmailEntity>;

// schema

export const UserIntegrationGmailSchema = SchemaFactory.createForClass(
  UserIntegrationGmailEntity,
);

// indexes

UserIntegrationGmailSchema.index({ userId: 1 });
UserIntegrationGmailSchema.index({ workspaceId: 1 });

// plugins

UserIntegrationGmailSchema.plugin(mongooseDelete, {
  overrideMethods: 'all',
  deletedAt: true,
});
