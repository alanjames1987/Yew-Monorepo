import { ApiProperty } from '@nestjs/swagger';

import { Schema } from 'mongoose';

export class BaseSchema {
  constructor(options: any) {
    Object.assign(this, options);

    this.id = false;

    // we should keep the version key
    // this is so we can later use the version key to determine if the record should be updated by a user
    // imagine a situation where two users are editing the same record at the same time
    // user 1 visits a page of the app and gets record A, which has __v = 0
    // user 2 visits the same page and gets record A, which has also __v = 0
    // user 1 submits an update for record A, sending their cached version key of 0
    // the update from user 1 completes and the record's version key is now 1
    // user 2 submits an update for record A, sending their cached version key of 0
    // the server can then reject the update because the version key is out of sync
    // we will then have to show out of sync changes on the frontend somehow by performing a GET and a diff
    // this.versionKey = false;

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

  // public versionKey: false;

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
