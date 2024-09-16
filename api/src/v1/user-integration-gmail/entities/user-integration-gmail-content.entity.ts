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
    collection: 'user-integration-gmail-content',
  }),
)
export class UserIntegrationGmailContentEntity extends ModelBaseSoftDelete {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    required: true,
  })
  public userId: MongooseSchema.Types.ObjectId;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    required: true,
  })
  public integrationId: MongooseSchema.Types.ObjectId;

  // this is the id of the email in the Gmail API
  @Prop({
    type: String,
    required: true,
  })
  public messageId: String;

  // this is the id of the thread in the Gmail API
  @Prop({
    type: String,
    required: true,
  })
  public threadId: String;

  @Prop({
    type: String,
    default: '',
    trim: true,
  })
  public subject: string;

  @Prop({
    type: String,
    required: true,
    trim: true,
  })
  public fromEmail: string;

  @Prop({
    type: String,
    default: '',
    trim: true,
  })
  public fromName: string;

  @Prop({
    type: String,
    default: '',
    trim: true,
  })
  public bodyPlain: string;

  @Prop({
    type: String,
    default: '',
    trim: true,
  })
  public bodyHtml: string;

  @Prop({
    type: Date,
    required: true,
  })
  public deliveredAt: Date;
}

// document

export type UserIntegrationGmailContentDocument =
  HydratedDocument<UserIntegrationGmailContentEntity>;

// schema

export const UserIntegrationGmailContentSchema = SchemaFactory.createForClass(
  UserIntegrationGmailContentEntity,
);

// indexes

UserIntegrationGmailContentSchema.index({ userId: 1 });
UserIntegrationGmailContentSchema.index({ integrationId: 1 });

// plugins

UserIntegrationGmailContentSchema.plugin(mongooseDelete, {
  overrideMethods: 'all',
  deletedAt: true,
});
