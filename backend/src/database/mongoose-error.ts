import { ArgumentsHost, Catch, BadRequestException } from '@nestjs/common';

import { Error as MongooseError } from 'mongoose';
// import { MongoError } from 'mongodb';

// TODO: improve the structure of error messages
// they conform to NestJS error messages
// which is good, but not ideal

@Catch(MongooseError.ValidationError)
export class MongooseValidationErrorFilter {
  catch(exception: MongooseError.ValidationError, host: ArgumentsHost): any {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse();
    const err = new BadRequestException();
    err.message = exception.message;
    return response.status(400).json(err);
  }
}

@Catch(MongooseError.CastError)
export class MongooseCastErrorFilter {
  catch(exception: MongooseError.CastError, host: ArgumentsHost): any {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse();
    const err = new BadRequestException();
    err.message = `cast error: ${exception.value} to ${exception.kind} at ${exception.path} property`;
    return response.status(400).json(err);
  }
}

// @Catch(MongoError)
// export class MongoErrorFilter {
//   catch(exception: MongoError, host: ArgumentsHost): any {
//     const ctx = host.switchToHttp();
//     const response = ctx.getResponse();
//     const err = new BadRequestException();
//     if (exception.code === 11000) {
//       err.message = `duplicate key: ${exception.message}`;
//       return response.status(409).json(err);
//     }
//     err.message = `mongo error: ${exception.message}`;
//     return response.status(400).json(err);
//   }
// }
