import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { timingSafeEqual } from 'node:crypto';

import { WORKER_API_TOKEN } from '../../common/config/secrets';

export const WORKER_TOKEN_HEADER = 'x-canknowpy-worker-token';

/**
 * Guards the internal worker API (Epic Ur41rC5J, Phase 3 step 4): a request
 * must carry WORKER_API_TOKEN in the x-canknowpy-worker-token header. Disabled
 * entirely (every request refused) when WORKER_API_TOKEN is not configured,
 * so the API can't be open by accident.
 */
@Injectable()
export class WorkerTokenGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const presented = request.headers?.[WORKER_TOKEN_HEADER];

    if (!WORKER_API_TOKEN || typeof presented !== 'string') {
      throw new ForbiddenException();
    }

    const expected = Buffer.from(WORKER_API_TOKEN);
    const actual = Buffer.from(presented);
    if (
      expected.length !== actual.length ||
      !timingSafeEqual(expected, actual)
    ) {
      throw new ForbiddenException();
    }
    return true;
  }
}
