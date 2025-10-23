import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { InjectModel } from '@nestjs/mongoose';

import { Model } from 'mongoose';

import * as argon2 from 'argon2';

// system libs

import {
  ServiceValuesReadMany,
  ServiceValuesReadOne,
  ServiceValuesDeleteOne,
} from '../../dto/services';

// DTOs

import { SessionCreateOneBodyDTO } from './dto/create-one.dto';

import { SessionReadManyQueryDTO } from './dto/read-many.dto';

// schemas

import { SessionEntity } from './entities/session.entity';

// services

import { UserService, ServiceValuesUserReadMany } from '../user/user.service';

// service values
// these classes are for type hinting when passing in values to service functions

// this is not suppose to be extended from ServiceValuesCreateOne
// this class is the only class that does not have a user property
// because this is used to log the user in
export class ServiceValuesSessionCreateOne {
  dto: SessionCreateOneBodyDTO;
  // this is the sessionId that express-session creates and uses with Redis to store the session
  sessionId: string;
}

export class ServiceValuesSessionReadMany extends ServiceValuesReadMany {
  dto: SessionReadManyQueryDTO;
}

export class ServiceValuesSessionReadOne extends ServiceValuesReadOne {}

export class ServiceValuesSessionDeleteOne extends ServiceValuesDeleteOne {}

@Injectable()
export class SessionService {
  constructor(
    @InjectModel(SessionEntity.name)
    private readonly sessionModel: Model<SessionEntity>,

    @Inject(UserService)
    private readonly userService: UserService,
  ) {}

  async createOne(values: ServiceValuesSessionCreateOne) {
    // look for any existing sessions with the same sessionId
    const existingSession = await this.sessionModel.findOne({
      sessionId: values.sessionId,
    });

    // if the session already exists return the existing session
    if (existingSession) {
      return existingSession;
    }

    // get a user by their email
    const results = await this.userService.readMany(
      new ServiceValuesUserReadMany({
        user: {
          // TODO: change this to something to indicate that this is a "system" user
          role: 'system',
        },
        dto: {
          limit: 1,
          inEmails: [values.dto.email],
        },
      }),
    );

    if (results.results.length === 0) {
      // TODO: determine if this is the right error
      throw new NotFoundException(
        `user with email ${values.dto.email} not found`,
      );
    }

    const user = results.results[0];

    // // validate the password

    // TODO: move this to the user service... possibly
    // the session service should not have to know what hashing algorithm is used
    const isValid = await argon2.verify(user.password, values.dto.password);

    if (!isValid) {
      // TODO: determine if this is the right error
      throw new BadRequestException(`password is invalid`);
    }

    // create a session

    const session = new this.sessionModel({
      userId: user._id,
      sessionId: values.sessionId,
    });

    const record = await session.save();

    return record;
  }

  async readMany(values: ServiceValuesSessionReadMany): Promise<any> {
    // TODO: add security

    const total = await this.sessionModel.countDocuments(
      values.dto.filterQuery,
    );

    const results = await this.sessionModel
      .find(values.dto.filterQuery)
      .sort(values.dto.sortQuery)
      .skip(values.dto.skip)
      .limit(values.dto.limit);

    return {
      total: total,
      results: results,
    };
  }

  async readOne(values: ServiceValuesSessionReadOne) {
    const record = await this.sessionModel.findById(values._id);

    // TODO: add security

    // TODO: throw error if record is not found

    return record;
  }

  async deleteOne(values: ServiceValuesSessionDeleteOne) {
    const record = await this.sessionModel.findById(values._id);

    // TODO: add security
    // TODO: determine if user can delete record

    await record.delete();
  }
}
