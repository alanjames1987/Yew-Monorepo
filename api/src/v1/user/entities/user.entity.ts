import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

import { HydratedDocument } from 'mongoose';

import * as mongooseDelete from 'mongoose-delete';

import { isEmail } from 'class-validator';

import * as argon2 from 'argon2';

// system libs

import {
  BaseSchema,
  ModelBaseSoftDelete,
} from '../../../database/mongoose-model';

// entity

@Schema(
  new BaseSchema({
    collection: 'user',
    toJSON: {
      transform: (doc, ret) => {
        delete ret.password;
        console.log('toJSON');
        return ret;
      },
    },
    toObject: {
      transform: (doc, ret) => {
        delete ret.password;
        console.log('toObject');
        return ret;
      },
    },
  }),
)
export class UserEntity extends ModelBaseSoftDelete {
  @Prop({
    type: String,
    trim: true,
    default: '',
  })
  public name: string;

  // eventually we want to allow users to have multiple emails
  // we will create another collection for a user's emails
  @Prop({
    type: String,
    lowercase: true,
    trim: true,
    required: true,
    set: (value: string) => {
      // remove all whitespace
      return value.replace(/[\t\s]+/g, '');
    },
    validate: (value: string) => {
      return isEmail(value);
    },
  })
  public email: string;

  // eventually we would like to keep a short history of the user's passwords
  // this is in case we want to for users to change their passwords every X days
  // we will create another collection for a user's passwords

  // we might consider saving hash passwords in a separate collection
  // this would also allow for better security
  @Prop({
    type: String,
    trim: true,
    required: true,
    validate: (value: string) => {
      const minLength = 8;
      if (value.length < minLength) {
        return new Error(
          `password must be longer than or equal to ${minLength} characters`,
        );
      }
      return true;
    },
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

// hooks

UserSchema.pre('save', async function () {
  const user = this as UserEntity;

  // hash the password
  // this has to be done in a pre save and not pre validate
  // this also has to be done outside of a `set` hook on the prop

  // this is because the `validate` hook on the prop checks the raw value of the property
  // `set` runs before `validate` and would create a password that always passes the validation

  // this needs to be run after a pre validate hook
  // because we don't want to hash the password if it is not valid
  user.password = await argon2.hash(user.password);
});

// indexes

// indexes have to be applied like this in order to pass e2e tests
// e2e tests run in an in memory database, and Mongoose does not automatically create indexes
UserSchema.index(
  { email: 1 },
  {
    unique: true,
    // partialFilterExpression: {
    // deleted: false,
    // },
  },
);

UserSchema.index({ lastActiveAt: 1 });

// plugins

UserSchema.plugin(mongooseDelete, {
  overrideMethods: 'all',
  deletedAt: true,
});
