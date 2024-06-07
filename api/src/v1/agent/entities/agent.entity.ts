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
    collection: 'agent',
  }),
)
export class AgentEntity extends ModelBaseSoftDelete {
  // TODO: somehow add a field for what type of LLM is used

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    required: true,
  })
  public userId: MongooseSchema.Types.ObjectId;

  @Prop({
    type: String,
    default: '',
  })
  public name: string;

  @Prop({
    type: String,
    default: '',
  })
  public prompt: string;
}

// document

export type AgentDocument = HydratedDocument<AgentEntity>;

// schema

export const AgentSchema = SchemaFactory.createForClass(AgentEntity);

// indexes

AgentSchema.index({ userId: 1 });
AgentSchema.index({ agentId: 1 });
AgentSchema.index({ workspaceId: 1 });

// plugins

AgentSchema.plugin(mongooseDelete, {
  overrideMethods: 'all',
  deletedAt: true,
});
