import { ApiProperty } from '@nestjs/swagger';

import { Schema } from 'mongoose';

export class BaseSchema {
  constructor(options: any) {
    Object.assign(this, options);

    this.id = false;

    this.versionKey = false;

    this.timestamps = {
      createdAt: 'createdAt',
      updatedAt: 'updatedAt',
    };

    this.toObject = {
      virtuals: true,
    };

    this.toJSON = {
      virtuals: true,
    };

    if (options.toObject) {
      this.toObject = options.toObject;
    }

    if (options.toJSON) {
      this.toJSON = options.toJSON;
    }
  }

  public collection: string;

  public id: boolean;

  public versionKey: false;

  public timestamps: any;

  public toObject: any;

  public toJSON: any;
}

export class ModelBase {
  // ApiProperty is here for documentation
  @ApiProperty({
    type: Schema.Types.ObjectId,
  })
  public _id: string;

  // ApiProperty is here for documentation
  // timestamp properties are added by Mongoose
  @ApiProperty({
    type: Date,
  })
  public createdAt: Date;

  // ApiProperty is here for documentation
  // timestamp properties are added by Mongoose
  @ApiProperty({
    type: Date,
  })
  public updatedAt: Date;
}

type DeleteFunction = (callback?) => void;

export class ModelBaseSoftDelete extends ModelBase {
  // ApiProperty is here for documentation only
  // deleted is added by Mongoose soft delete
  @ApiProperty({
    type: Boolean,
  })
  public deleted: boolean;

  // ApiProperty is here for documentation only
  // deletedAt is added by Mongoose soft delete
  @ApiProperty({
    type: Date,
  })
  public deletedAt: Date;

  // ApiProperty is here for documentation only
  // delete is added by Mongoose soft delete
  public delete: DeleteFunction;
}
