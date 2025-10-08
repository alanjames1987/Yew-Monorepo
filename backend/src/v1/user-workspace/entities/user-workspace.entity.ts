// Mongoose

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
    collection: 'user-workspace',
  }),
)
export class UserWorkspaceEntity extends ModelBaseSoftDelete {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    required: true,
  })
  public userFromId: MongooseSchema.Types.ObjectId;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    required: true,
  })
  public userToId: MongooseSchema.Types.ObjectId;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    required: true,
  })
  public workspaceId: MongooseSchema.Types.ObjectId;

  // TODO: determine the structure of the permissions
  @Prop({
    default: [],
  })
  public permissions: string[];

  // this property is the name of the workspace
  // it is stored here for easier searching of workspaces
  // the value is set and updated in the workspace service
  //  when a workspace is created and updated
  @Prop({
    type: String,
    trim: true,
    default: '',
  })
  public name: string;
}

// document

export type UserWorkspaceDocument = HydratedDocument<UserWorkspaceEntity>;

// schema

export const UserWorkspaceSchema =
  SchemaFactory.createForClass(UserWorkspaceEntity);

// indexes

UserWorkspaceSchema.index({ userFromId: 1 });
UserWorkspaceSchema.index({ userToId: 1 });
UserWorkspaceSchema.index({ workspaceId: 1 });

// plugins

UserWorkspaceSchema.plugin(mongooseDelete, {
  overrideMethods: 'all',
  deletedAt: true,
});
