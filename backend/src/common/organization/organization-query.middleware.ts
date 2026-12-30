import {
  BadRequestException,
  Injectable,
  NestMiddleware,
} from '@nestjs/common';
import { NextFunction, Response } from 'express';
import { isUUID } from 'class-validator';

import type { BaseRequest } from '../dto/requests';

// Takes `organizationId` off the query string and onto the request (Trello
// ejNdM3Ei), before guards and validation run. Every route takes it, so no
// query DTO declares it: the validation pipe refuses parameters a DTO
// doesn't declare, and Express 5's req.query is a getter that can't be
// edited in place, so this replaces it on the request with a copy that
// leaves the parameter out.
@Injectable()
export class OrganizationQueryMiddleware implements NestMiddleware {
  use(req: BaseRequest, _res: Response, next: NextFunction) {
    const query = (req.query ?? {}) as Record<string, unknown>;
    if (!('organizationId' in query)) {
      next();
      return;
    }

    const { organizationId, ...rest } = query;
    Object.defineProperty(req, 'query', {
      value: rest,
      writable: true,
      configurable: true,
      enumerable: true,
    });

    if (typeof organizationId !== 'string' || !isUUID(organizationId)) {
      next(new BadRequestException('organizationId must be a UUID'));
      return;
    }
    req.organizationId = organizationId;
    next();
  }
}
