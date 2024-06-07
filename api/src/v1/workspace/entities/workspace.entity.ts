/**
 * A workspace is a collection of documents and integrations that a user can setup.
 * The workspace can be shared with other users within the organization.
 * Each workspace allows for specific permissions to be set.
 * These permissions are set on the userWorkspace collection, which is a junction collection.
 */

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
    collection: 'workspace',
  }),
)
export class WorkspaceEntity extends ModelBaseSoftDelete {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    required: true,
  })
  public userId: MongooseSchema.Types.ObjectId;

  @Prop({
    type: String,
    trim: true,
    default: '',
  })
  public name: string;
}

// document

export type WorkspaceDocument = HydratedDocument<WorkspaceEntity>;

// schema

export const WorkspaceSchema = SchemaFactory.createForClass(WorkspaceEntity);

// indexes

WorkspaceSchema.index({ userId: 1 });

// plugins

WorkspaceSchema.plugin(mongooseDelete, {
  overrideMethods: 'all',
  deletedAt: true,
});
