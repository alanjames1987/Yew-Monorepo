import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';

import { CustomLoggerService } from '../logger/logger.service';
import { OauthRefreshLockService } from '../credential/oauth-refresh-lock.service';
import { SessionService } from '../session/session.service';
import { OauthCodeService } from '../../v1/oauth-flow/oauth-code.service';

// Removes expired sessions, OAuth refresh locks and authorization codes.
// Housekeeping only: every read already ignores expired rows, and running
// this in several processes at once is harmless. Access and refresh tokens
// are kept on purpose, as the audit trail of what was issued.
@Injectable()
export class ExpiredRowCleanupService {
  constructor(
    private readonly sessionService: SessionService,
    private readonly oauthRefreshLockService: OauthRefreshLockService,
    private readonly oauthCodeService: OauthCodeService,
    private readonly logger: CustomLoggerService,
  ) {}

  @Cron(CronExpression.EVERY_10_MINUTES)
  async deleteExpired(): Promise<void> {
    const results = await Promise.allSettled([
      this.sessionService.deleteExpired(),
      this.oauthRefreshLockService.deleteExpired(),
      this.oauthCodeService.deleteExpired(),
    ]);

    for (const result of results) {
      if (result.status === 'rejected') {
        this.logger.errorWithContext(
          'Error deleting expired rows',
          result.reason instanceof Error ? result.reason.stack || '' : '',
          { module: 'ExpiredRowCleanupService', method: 'deleteExpired' },
        );
      }
    }
  }
}
