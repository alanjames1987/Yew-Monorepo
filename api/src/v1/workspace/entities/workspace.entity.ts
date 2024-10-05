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

  // this is the embedding model that was used to generate the embedding
  // whatever embedding model used to generate the embedding
  // is also used to search for the data later
  @Prop({
    type: String,
    trim: true,
    default: '',
  })
  public embedding: string;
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
