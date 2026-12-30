import manifest from '../manifest.json';

import {
  ContentExistenceChecker,
  ContentStateReader,
  CredentialRefresher,
  IntegrationCredentials,
  IntegrationLogger,
  KnownExternalIdsReader,
  stringValue,
} from '../../_base/main';
import { normalizeBaseUrl } from '../../_base/http';
import { CalDavCalendarIntegration } from '../../_base/caldav-calendar';
import { IcalEvent } from '../../_base/ical';
import type {
  IntegrationExport,
  IntegrationManifest,
} from '../../../common/integration-loader/integration-loader.service';

export {
  CalDavCalendarTask as NextcloudCalendarTask,
  CalDavCalendarTaskResult as NextcloudCalendarTaskResult,
} from '../../_base/caldav-calendar';

/** Nextcloud keeps every user's calendars at a fixed address. */
export class NextcloudCalendarIntegration extends CalDavCalendarIntegration {
  protected readonly service = 'Nextcloud';
  protected readonly idPrefix = 'nextcloud-calendar:';
  private serverUrl: string;
  private home: URL;

  constructor(
    credentials: IntegrationCredentials,
    contentExists?: ContentExistenceChecker,
    credentialService?: CredentialRefresher,
    userIntegrationId?: string,
    logger?: IntegrationLogger,
    contentStateReader?: ContentStateReader,
    integrationManifest?: Partial<IntegrationManifest>,
    knownExternalIdsReader?: KnownExternalIdsReader,
  ) {
    super(
      credentials,
      contentExists,
      credentialService,
      userIntegrationId,
      logger,
      contentStateReader,
      integrationManifest,
      knownExternalIdsReader,
    );
    this.serverUrl = normalizeBaseUrl(stringValue(credentials.serverUrl) ?? '');
    const username = stringValue(credentials.username) ?? '';
    this.useLogin(
      username,
      stringValue(credentials.appPassword) ?? '',
      credentials.calendars,
    );
    // CalDAV answers with absolute paths, so requests start at the origin.
    // Registration builds every integration without credentials.
    const url = URL.canParse(this.serverUrl)
      ? new URL(this.serverUrl)
      : new URL('http://localhost');
    this.home = new URL(
      `${url.pathname.replace(/\/$/, '')}/remote.php/dav/calendars/${username}/`,
      url.origin,
    );
  }

  protected calendarHome(): Promise<string> {
    return Promise.resolve(this.home.toString());
  }

  protected defaultOrigin(): string {
    return this.home.origin;
  }

  // Opens the day in the Calendar app; it has no link to one event
  protected sourceOf(event: IcalEvent): string {
    const day = event.start?.local.slice(0, 10);
    return day
      ? `${this.serverUrl}/index.php/apps/calendar/timeGridDay/${day}`
      : `${this.serverUrl}/index.php/apps/calendar`;
  }
}

export const integration: IntegrationExport = () => {
  return {
    // JSON imports widen string literals (authType, display)
    manifest: manifest as IntegrationManifest,
    Integration: NextcloudCalendarIntegration,
  };
};
