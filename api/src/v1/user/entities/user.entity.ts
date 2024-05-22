// Mongoose

import { Document } from 'mongoose';
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import * as mongooseDelete from 'mongoose-delete';

import { isEmail } from 'class-validator';

// system libs

import {
  BaseSchema,
  ModelBaseSoftDelete,
} from '../../../database/mongoose-model';

@Schema(
  new BaseSchema({
    collection: 'user',
  }),
)
export class UserEntity extends ModelBaseSoftDelete {
  @Prop({
    type: String,
    lowercase: true,
    trim: true,
    required: true,
    set: (value: string) => {
      // remove all whitespace
      return value.replace(/[\t\s]+/g, ' ');
    },
    validate: (value: string) => {
      return isEmail(value);
    },
  })
  public email: string;

  @Prop({
    type: String,
    trim: true,
    default: '',
  })
  public name: string;

  @Prop({
    type: Date,
    default: null,
  })
  public lastActiveAt: Date;
}

export type UserDocument = UserEntity & Document;

export const UserSchema = SchemaFactory.createForClass(UserEntity);

// indexes

UserSchema.index(
  { email: 1 },
  {
    unique: true,
    partialFilterExpression: {
      deleted: false,
    },
  },
);

// plugins

UserSchema.plugin(mongooseDelete, {
  overrideMethods: 'all',
  deletedAt: true,
});
