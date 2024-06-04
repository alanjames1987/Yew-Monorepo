import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

import { HydratedDocument } from 'mongoose';

import * as mongooseDelete from 'mongoose-delete';

import { isEmail } from 'class-validator';

// system libs

import {
  BaseSchema,
  ModelBaseSoftDelete,
} from '../../../database/mongoose-model';

// entity

@Schema(
  new BaseSchema({
    collection: 'user',
  }),
)
export class UserEntity extends ModelBaseSoftDelete {
  @Prop({
    type: String,
    trim: true,
    default: '',
  })
  public name: string;
  
  @Prop({
    type: String,
    lowercase: true,
    trim: true,
    required: true,
    unique: true,
    set: (value: string) => {
      // remove all whitespace
      return value.replace(/[\t\s]+/g, '');
    },
    validate: (value: string) => {
      console.log(value);
      return isEmail(value);
    },
  })
  public email: string;

  // TODO: hash this
  @Prop({
    type: String,
    trim: true,
    required: true,
  })
  public password: string;

  @Prop({
    type: Date,
    default: null,
  })
  public lastActiveAt: Date;
}

// document

export type UserDocument = HydratedDocument<UserEntity>;

// schema

export const UserSchema = SchemaFactory.createForClass(UserEntity);

// indexes

UserSchema.index(
  { email: 1 },
  // {
  //   unique: true,
  //   partialFilterExpression: {
  //     deleted: false,
  //   },
  // },
);

UserSchema.index({ lastActiveAt: 1 });

// plugins

UserSchema.plugin(mongooseDelete, {
  overrideMethods: 'all',
  deletedAt: true,
});
