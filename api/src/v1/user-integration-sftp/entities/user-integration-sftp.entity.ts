import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

import { HydratedDocument, Schema as MongooseSchema } from 'mongoose';

// system libs

import { ModelBaseSoftDelete } from '../../../database/mongoose-model';

export type UserIntegrationSFTPDocument =
  HydratedDocument<UserIntegrationSFTPModel>;

@Schema({
  timestamps: true,
})
export class UserIntegrationSFTPModel extends ModelBaseSoftDelete {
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

export const UserIntegrationSFTPSchema = SchemaFactory.createForClass(
  UserIntegrationSFTPModel,
);
