import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

import { HydratedDocument, Schema as MongooseSchema } from 'mongoose';

import { default as mongooseDelete } from 'mongoose-delete';

// system libs

import {
  BaseSchema,
  ModelBaseSoftDelete,
} from '../../../database/mongoose-model';

// entity

class ToEmail {
  public email: string;
  public name: string;
}

@Schema(
  new BaseSchema({
    collection: 'user-integration-gmail-content',
  }),
)
export class UserIntegrationGmailContentEntity extends ModelBaseSoftDelete {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    required: true,
    index: true,
  })
  public userId: MongooseSchema.Types.ObjectId;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    required: true,
    index: true,
  })
  public integrationId: MongooseSchema.Types.ObjectId;

  // @Prop({
  //   type: Object,
  //   default: {},
  // })
  // public raw: any;

  // this is the id of the email in the Gmail API
  @Prop({
    type: String,
    required: true,
    unique: true,
  })
  public gmail_messageId: String;

  // this is the id of the thread in the Gmail API
  @Prop({
    type: String,
    required: true,
    index: true,
  })
  public gmail_threadId: String;

  @Prop({
    type: String,
    default: '',
    trim: true,
  })
  public subject: string;

  // the email of the recipients of the email
  // toEmail is an array because email can be sent to multiple recipients
  // this can be optimized later and should remain an array of objects for now
  @Prop({
    type: [ToEmail],
    default: [],
    index: true,
  })
  public toEmail: ToEmail[];

  // the email of the sender of the email
  @Prop({
    type: String,
    // the parser isn't parsing fromEmail correctly sometimes
    // so I am giving this a default value
    // instead of making it required
    default: '',
    trim: true,
    index: true,
  })
  public fromEmail: string;

  // the name of the sender of the email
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

UserIntegrationGmailContentSchema.index({ createdAt: 1 });
UserIntegrationGmailContentSchema.index({ updatedAt: 1 });

// plugins

UserIntegrationGmailContentSchema.plugin(mongooseDelete, {
  overrideMethods: 'all',
  deletedAt: true,
});
