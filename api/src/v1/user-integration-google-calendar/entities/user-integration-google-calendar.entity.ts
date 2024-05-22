import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

import { HydratedDocument, Schema as MongooseSchema } from 'mongoose';

// system libs

import { ModelBaseSoftDelete } from '../../../database/mongoose-model';

export type UserIntegrationGoogleCalendarDocument =
  HydratedDocument<UserIntegrationGoogleCalendarModel>;

@Schema({
  timestamps: true,
})
export class UserIntegrationGoogleCalendarModel extends ModelBaseSoftDelete {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    required: true,
  })
  public userId: MongooseSchema.Types.ObjectId;

  @Prop({
    required: true,
  })
  public accessToken: string;

  @Prop({
    required: true,
  })
  public refreshToken: string;
}

export const UserIntegrationGoogleCalendarSchema = SchemaFactory.createForClass(
  UserIntegrationGoogleCalendarModel,
);
