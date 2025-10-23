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

  // this is the id token
  // this is used to identify the user on the Google servers
  // TODO: consider renaming this to something that matches our style
  @Prop({
    required: true,
  })
  public idToken: string;

  @Prop({
    required: true,
  })
  public tokenType: string;

  @Prop({
    required: true,
  })
  public scope: string;

  @Prop({
    required: true,
  })
  public accessToken: string;

  @Prop({
    // required: true,
    // TODO: this is temporary while testing
    // refresh tokens are only sent the first time a user links their account
    default: '',
  })
  public refreshToken: string;

  @Prop({
    required: true,
  })
  public expiresAt: number;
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

UserIntegrationGmailSchema.index({ createdAt: 1 });
UserIntegrationGmailSchema.index({ updatedAt: 1 });

// plugins

UserIntegrationGmailSchema.plugin(mongooseDelete, {
  overrideMethods: 'all',
  deletedAt: true,
});
