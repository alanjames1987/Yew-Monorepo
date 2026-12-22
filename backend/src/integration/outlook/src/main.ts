import manifest from '../manifest.json';

import {
  BaseContent,
  BaseIntegration,
  BaseTask,
  BaseTaskOutput,
  BaseTaskResult,
  ContentExistenceChecker,
  contentStateMetadata,
  ContentStateReader,
  CredentialRefresher,
  Identity,
  IdentityRole,
  IntegrationCredentials,
  IntegrationLogger,
  KnownExternalIdsReader,
  reservedCredential,
} from '../../_base/main';
import { ApiError } from '../../_base/http';
import {
  authorizationUrl,
  exchangeCode,
  OAuthClient,
  tokenCredentials,
} from '../../_base/oauth';
import { GRAPH_URL, GraphPage, microsoftProvider } from '../../_base/microsoft';
import type {
  IntegrationExport,
  IntegrationManifest,
} from '../../../common/integration-loader/integration-loader.service';
import { MAX_FILE_TEXT_LENGTH } from '../../../common/file-text/extract-file-text';
import { htmlToText } from '../../../common/html-text/html-to-text';
import { outlookLogs } from './outlook.log';

const OUTLOOK = microsoftProvider('Microsoft Outlook', ['Mail.Read']);
const ID_PREFIX = 'outlook:';
const PAGE_SIZE = 50;
const MESSAGE_FIELDS = [
  'subject',
  'body',
  'from',
  'toRecipients',
  'ccRecipients',
  'receivedDateTime',
  'webLink',
  'conversationId',
  'changeKey',
].join(',');
// Folders whose mail isn't worth finding
const SKIPPED_FOLDERS = ['deleteditems', 'junkemail', 'drafts', 'outbox'];

export type OutlookTaskType = 'start' | 'listMessages';

export interface OutlookTaskPayload {
  folder?: { id: string; name: string };
  // The next page, from Graph; none for the folder's first page
  link?: string;
}

export class OutlookTask extends BaseTask<OutlookTaskPayload> {
  type: OutlookTaskType;

  constructor(type: OutlookTaskType, payload: OutlookTaskPayload = {}) {
    super({ type, payload });
    this.type = type;
  }
}

export class OutlookTaskResult extends BaseTaskResult {
  output: BaseTaskOutput[];
  tasks: OutlookTask[];
  syncState?: Record<string, string | null>;

  constructor(config: Partial<OutlookTaskResult> = {}) {
    super();
    this.output = config.output || [];
    this.tasks = config.tasks || [];
    if (config.syncState) {
      this.syncState = config.syncState;
    }
  }
}

interface GraphAddress {
  emailAddress?: { name?: string; address?: string };
}

export interface OutlookMessage {
  id: string;
  '@removed'?: unknown;
  subject?: string | null;
  body?: { contentType: 'html' | 'text'; content: string };
  from?: GraphAddress | null;
  toRecipients?: GraphAddress[];
  ccRecipients?: GraphAddress[];
  receivedDateTime?: string;
  webLink?: string;
  conversationId?: string;
  changeKey?: string;
}

interface MailFolder {
  id: string;
  displayName: string;
  childFolderCount: number;
}

/**
 * Lists each folder with a Graph delta query: the first sync reads every
 * message, later ones only what changed or was deleted since. A message is
 * saved per folder, so moving it removes one copy and saves another.
 */
export class OutlookIntegration extends BaseIntegration {
  private client: OAuthClient;
  private syncState: Record<string, unknown>;

  static generateAuthorizationUrl(
    redirectUri: string,
    state: string,
    integrationConfig?: Record<string, unknown>,
  ): string {
    return authorizationUrl(OUTLOOK, redirectUri, state, integrationConfig);
  }

  static exchangeCodeForTokens(
    code: string,
    redirectUri: string,
    integrationConfig?: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    return exchangeCode(OUTLOOK, code, redirectUri, integrationConfig);
  }

  static validateTokens(
    tokens: Record<string, unknown>,
  ): IntegrationCredentials {
    return tokenCredentials(tokens);
  }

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
    this.client = new OAuthClient(
      OUTLOOK,
      credentials,
      credentialService,
      userIntegrationId,
    );
    this.syncState = reservedCredential(credentials, '__syncState');
  }

  public async validateAuthentication(): Promise<boolean> {
    try {
      await this.client.getJson(`${GRAPH_URL}/me/mailFolders/inbox`);
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger?.errorWithContext(
        outlookLogs.authenticationValidationFailed.replace({ error: message }),
        error instanceof Error ? error.stack || '' : message,
        this.logContext('validateAuthentication'),
      );
      return false;
    }
  }

  public async runTask(task: OutlookTask): Promise<OutlookTaskResult> {
    this.logger?.logWithContext(
      outlookLogs.taskReceived.replace({ taskType: task.type }),
      this.logContext('runTask'),
    );
    if (task.type === 'start') {
      return this.start();
    }
    if (task.type === 'listMessages' && task.payload.folder) {
      return this.listMessages(task.payload.folder, task.payload.link);
    }
    this.logger?.warnWithContext(
      outlookLogs.taskTypeUnknown.replace({ taskType: task.type }),
      this.logContext('runTask'),
    );
    return new OutlookTaskResult();
  }

  public toContent(message: OutlookMessage): BaseContent {
    const body = message.body ?? { contentType: 'text', content: '' };
    const text =
      body.contentType === 'html' ? htmlToText(body.content) : body.content;
    const to = (message.toRecipients ?? []).map(formatAddress);
    const cc = (message.ccRecipients ?? []).map(formatAddress);

    return {
      title: message.subject || '(No Subject)',
      body: text.slice(0, MAX_FILE_TEXT_LENGTH),
      source: message.webLink ?? 'https://outlook.office.com/mail/',
      metadata: {
        from: message.from ? formatAddress(message.from) : null,
        to: to.join(', '),
        cc: cc.join(', '),
        conversationId: message.conversationId ?? null,
        changeKey: message.changeKey ?? null,
      },
      identities: [
        ...identitiesOf(message.from ? [message.from] : [], 'sender'),
        ...identitiesOf(message.toRecipients ?? [], 'recipient'),
        ...identitiesOf(message.ccRecipients ?? [], 'recipient'),
      ],
    };
  }

  /** Emails stay searchable by who sent and received them, like Gmail's. */
  public toSearchableText(content: BaseContent): string {
    const { from, to, cc } = content.metadata || {};
    return [super.toSearchableText(content), from, to, cc]
      .filter(Boolean)
      .join(' ')
      .trim();
  }

  private async start(): Promise<OutlookTaskResult> {
    const skipped = new Set<string>();
    for (const name of SKIPPED_FOLDERS) {
      const folder = await this.client
        .getJson<MailFolder>(`${GRAPH_URL}/me/mailFolders/${name}`)
        .catch(() => {
          return null;
        });
      if (folder) {
        skipped.add(folder.id);
      }
    }
    // A folder deleted in Outlook moves under Deleted Items, so a skipped
    // folder's subfolders are skipped too
    const folders = await this.listFolders(skipped);

    // Mail in folders that were deleted, or are skipped now
    const gone = [...(await this.getKnownExternalIds(ID_PREFIX))].filter(
      (id) => {
        return !folders.some((folder) => {
          return id.startsWith(folderPrefix(folder.id));
        });
      },
    );
    this.logger?.logWithContext(
      outlookLogs.foldersListed.replace({ folderCount: folders.length }),
      this.logContext('start'),
    );
    // Forget the delta links of folders that are gone
    const goneFolders = Object.keys(this.syncState).filter((key) => {
      return (
        key.startsWith('folder:') &&
        !folders.some((folder) => {
          return stateKey(folder.id) === key;
        })
      );
    });
    return new OutlookTaskResult({
      output: gone.map((id) => {
        return new BaseTaskOutput({ code: 200, id, deleted: true });
      }),
      syncState: goneFolders.length
        ? Object.fromEntries(
            goneFolders.map((key) => {
              return [key, null];
            }),
          )
        : undefined,
      tasks: folders.map((folder) => {
        const deltaLink = this.forceRefetch
          ? undefined
          : (this.syncState[stateKey(folder.id)] as string | undefined);
        return new OutlookTask('listMessages', {
          folder: { id: folder.id, name: folder.displayName },
          link: deltaLink,
        });
      }),
    });
  }

  private async listFolders(
    skipped: Set<string>,
    parentId?: string,
  ): Promise<MailFolder[]> {
    const folders: MailFolder[] = [];
    let link: string | undefined = parentId
      ? `${GRAPH_URL}/me/mailFolders/${parentId}/childFolders?$top=100`
      : `${GRAPH_URL}/me/mailFolders?$top=100`;
    while (link) {
      const page: GraphPage<MailFolder> =
        await this.client.getJson<GraphPage<MailFolder>>(link);
      folders.push(
        ...page.value.filter(({ id }) => {
          return !skipped.has(id);
        }),
      );
      link = page['@odata.nextLink'];
    }
    const children: MailFolder[] = [];
    for (const folder of folders) {
      if (folder.childFolderCount > 0) {
        children.push(...(await this.listFolders(skipped, folder.id)));
      }
    }
    return [...folders, ...children];
  }

  private async listMessages(
    folder: { id: string; name: string },
    link?: string,
  ): Promise<OutlookTaskResult> {
    let page: GraphPage<OutlookMessage>;
    try {
      page = await this.client.getJson<GraphPage<OutlookMessage>>(
        link ??
          `${GRAPH_URL}/me/mailFolders/${folder.id}/messages/delta?$select=${MESSAGE_FIELDS}`,
      );
    } catch (error) {
      // A delta link Graph has forgotten: list the folder from the start
      if (link && error instanceof ApiError && error.status === 410) {
        this.logger?.warnWithContext(
          outlookLogs.deltaExpired.replace({ folder: folder.name }),
          this.logContext('listMessages'),
        );
        return new OutlookTaskResult({
          tasks: [new OutlookTask('listMessages', { folder })],
          syncState: { [stateKey(folder.id)]: null },
        });
      }
      throw error;
    }

    const removed = page.value.filter((message) => {
      return message['@removed'];
    });
    const present = page.value.filter((message) => {
      return !message['@removed'];
    });
    const savedStates = await this.getContentState(
      present.map(({ id }) => {
        return messageId(folder.id, id);
      }),
    );
    const output = [
      ...removed.map((message) => {
        return new BaseTaskOutput({
          code: 200,
          id: messageId(folder.id, message.id),
          deleted: true,
        });
      }),
      ...present
        .filter((message) => {
          const saved = savedStates.get(messageId(folder.id, message.id));
          // A full listing after a forgotten delta link sees every message
          return (
            !saved ||
            this.forceRefetch ||
            contentStateMetadata(saved).changeKey !== message.changeKey
          );
        })
        .map((message) => {
          const content = this.toContent(message);
          return new BaseTaskOutput({
            code: 200,
            id: messageId(folder.id, message.id),
            timestamp: message.receivedDateTime
              ? new Date(message.receivedDateTime)
              : null,
            content,
            searchableText: this.toSearchableText(content),
          });
        }),
    ];

    const next = page['@odata.nextLink'];
    if (next) {
      return new OutlookTaskResult({
        output,
        tasks: [new OutlookTask('listMessages', { folder, link: next })],
      });
    }
    return new OutlookTaskResult({
      output,
      syncState: { [stateKey(folder.id)]: page['@odata.deltaLink'] ?? null },
    });
  }

  private logContext(method: string) {
    return {
      module: OutlookIntegration.name,
      method,
      userIntegrationId: this.userIntegrationId,
    };
  }
}

function folderPrefix(folderId: string): string {
  return `${ID_PREFIX}${folderId}:`;
}

function messageId(folderId: string, id: string): string {
  return `${folderPrefix(folderId)}${id}`;
}

function stateKey(folderId: string): string {
  return `folder:${folderId}`;
}

function formatAddress(address: GraphAddress): string {
  const { name, address: email } = address.emailAddress ?? {};
  return name && email && name !== email
    ? `${name} <${email}>`
    : email || name || '';
}

function identitiesOf(
  addresses: GraphAddress[],
  role: IdentityRole,
): Identity[] {
  return addresses.flatMap(({ emailAddress }) => {
    return [emailAddress?.address, emailAddress?.name]
      .filter((value): value is string => {
        return Boolean(value);
      })
      .map((value) => {
        return { value: value.toLowerCase(), role };
      });
  });
}

export const integration: IntegrationExport = () => {
  return {
    // JSON imports widen string literals (authType, display)
    manifest: manifest as IntegrationManifest,
    Integration: OutlookIntegration,
  };
};
