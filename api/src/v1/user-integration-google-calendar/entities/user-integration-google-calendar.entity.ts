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
    collection: 'user-integration-google-calendar',
  }),
)
export class UserIntegrationGoogleCalendarEntity extends ModelBaseSoftDelete {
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

export type UserIntegrationGoogleCalendarDocument =
  HydratedDocument<UserIntegrationGoogleCalendarEntity>;

// schema

export const UserIntegrationGoogleCalendarSchema = SchemaFactory.createForClass(
  UserIntegrationGoogleCalendarEntity,
);

// indexes

UserIntegrationGoogleCalendarSchema.index({ userId: 1 });
UserIntegrationGoogleCalendarSchema.index({ workspaceId: 1 });

// plugins

UserIntegrationGoogleCalendarSchema.plugin(mongooseDelete, {
  overrideMethods: 'all',
  deletedAt: true,
});
