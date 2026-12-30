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
import { ApiClient, normalizeBaseUrl } from '../../_base/http';
import { findCalendarHome } from '../../_base/caldav';
import { CalDavCalendarIntegration } from '../../_base/caldav-calendar';
import type {
  IntegrationExport,
  IntegrationManifest,
} from '../../../common/integration-loader/integration-loader.service';

export {
  CalDavCalendarTask,
  CalDavCalendarTaskResult,
} from '../../_base/caldav-calendar';

/**
 * Any CalDAV server. Its calendars are found the standard way (RFC 6764),
 * from the address given or /.well-known/caldav, so the same settings work
 * for iCloud, Fastmail, Radicale or Baikal.
 */
export class CalDavIntegration extends CalDavCalendarIntegration {
  protected readonly service = 'CalDAV';
  protected readonly idPrefix = 'caldav:';
  private server: URL;
  private webUrl: string | null;
  private home: Promise<string> | null = null;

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
    const serverUrl = normalizeBaseUrl(
      (stringValue(credentials.serverUrl) ?? '').trim(),
    );
    // Registration builds every integration without credentials
    this.server = URL.canParse(serverUrl)
      ? new URL(serverUrl)
      : new URL('http://localhost');
    this.useLogin(
      (stringValue(credentials.username) ?? '').trim(),
      stringValue(credentials.password) ?? '',
      credentials.calendars,
    );
    this.webUrl = (stringValue(credentials.webUrl) ?? '').trim() || null;
  }

  protected calendarHome(): Promise<string> {
    this.home ??= findCalendarHome(
      new ApiClient(this.service, this.server.origin, this.authHeaders),
      // The client encodes paths itself
      decodeURIComponent(this.server.pathname).replace(/\/?$/, '/'),
    );
    return this.home;
  }

  protected defaultOrigin(): string {
    return this.server.origin;
  }

  protected sourceOf(): string {
    return this.webUrl ?? this.server.toString();
  }
}

export const integration: IntegrationExport = () => {
  return {
    // JSON imports widen string literals (authType, display)
    manifest: manifest as IntegrationManifest,
    Integration: CalDavIntegration,
  };
};
