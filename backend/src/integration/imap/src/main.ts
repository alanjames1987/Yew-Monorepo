import manifest from '../manifest.json';

import { AddressObject, simpleParser } from 'mailparser';

import {
  BaseContent,
  BaseIntegration,
  BaseTask,
  BaseTaskOutput,
  BaseTaskResult,
  ContentExistenceChecker,
  ContentStateReader,
  CredentialRefresher,
  Identity,
  IdentityRole,
  IntegrationCredentials,
  IntegrationLogger,
  KnownExternalIdsReader,
  stringValue,
} from '../../_base/main';
import type {
  IntegrationExport,
  IntegrationManifest,
} from '../../../common/integration-loader/integration-loader.service';
import { MAX_FILE_TEXT_LENGTH } from '../../../common/file-text/extract-file-text';
import { htmlToText } from '../../../common/html-text/html-to-text';
import { imapLogs } from './imap.log';
import { ImapFolder, ImapLogin, ImapSession, openSession } from './session';

const ID_PREFIX = 'imap:';
const DEFAULT_PORT = 993;
const MESSAGES_PER_TASK = 50;
// Text comes before attachments, so the start of a message is enough
const MAX_MESSAGE_BYTES = 2 * 1024 * 1024;
// Folders whose mail isn't worth finding
const SKIPPED_SPECIAL_USE = ['\\Trash', '\\Junk', '\\Drafts'];
// Gmail's views over All Mail, which would only repeat its messages
const VIEW_SPECIAL_USE = ['\\All', '\\Flagged', '\\Important'];

export type ImapTaskType = 'start' | 'listFolder' | 'readMessages';

export interface ImapTaskPayload {
  folder?: string;
  uidValidity?: string;
  uids?: number[];
}

export class ImapTask extends BaseTask<ImapTaskPayload> {
  type: ImapTaskType;

  constructor(type: ImapTaskType, payload: ImapTaskPayload = {}) {
    super({ type, payload });
    this.type = type;
  }
}

export class ImapTaskResult extends BaseTaskResult {
  output: BaseTaskOutput[];
  tasks: ImapTask[];

  constructor(config: Partial<ImapTaskResult> = {}) {
    super();
    this.output = config.output || [];
    this.tasks = config.tasks || [];
  }
}

export interface ImapAddress {
  name: string | null;
  email: string | null;
}

export interface ImapRawEmail {
  folder: string;
  uidValidity: string;
  uid: number;
  messageId: string | null;
  subject: string | null;
  text: string;
  from: ImapAddress[];
  to: ImapAddress[];
  cc: ImapAddress[];
  date: Date | null;
  inReplyTo: string | null;
  attachments: string[];
  // Only the start of a large message was read
  truncated: boolean;
}

/**
 * Indexes any IMAP mailbox. A message's UID only means something with its
 * folder's UIDVALIDITY, so both are in its id: each sync compares a folder's
 * UIDs with the ids saved for it, reads the new messages and removes the
 * missing ones. A new UIDVALIDITY makes every saved id of the folder
 * missing, so the folder is read again from the start.
 */
export class ImapIntegration extends BaseIntegration {
  private login: ImapLogin;
  private chosenFolders: string[];
  private webmailUrl: string | null;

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
    const port = Number(String(credentials.port ?? '').trim());
    this.login = {
      host: (stringValue(credentials.host) ?? '').trim(),
      port: Number.isInteger(port) && port > 0 ? port : DEFAULT_PORT,
      username: (stringValue(credentials.username) ?? '').trim(),
      password: stringValue(credentials.password) ?? '',
    };
    this.chosenFolders = String(credentials.folders ?? '')
      .split(',')
      .map((name) => {
        return name.trim();
      })
      .filter(Boolean);
    this.webmailUrl =
      (stringValue(credentials.webmailUrl) ?? '').trim() || null;
  }

  public async validateAuthentication(): Promise<boolean> {
    try {
      await this.withSession((session) => {
        return session.listFolders();
      });
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger?.errorWithContext(
        imapLogs.authenticationValidationFailed.replace({ error: message }),
        error instanceof Error ? error.stack || '' : message,
        this.logContext('validateAuthentication'),
      );
      return false;
    }
  }

  public async runTask(task: ImapTask): Promise<ImapTaskResult> {
    this.logger?.logWithContext(
      imapLogs.taskReceived.replace({ taskType: task.type }),
      this.logContext('runTask'),
    );
    const { folder, uidValidity, uids } = task.payload;
    if (task.type === 'start') {
      return this.start();
    }
    if (task.type === 'listFolder' && folder) {
      return this.listFolder(folder);
    }
    if (task.type === 'readMessages' && folder && uidValidity) {
      return this.readMessages(folder, uidValidity, uids ?? []);
    }
    this.logger?.warnWithContext(
      imapLogs.taskTypeUnknown.replace({ taskType: task.type }),
      this.logContext('runTask'),
    );
    return new ImapTaskResult();
  }

  public toContent(raw: ImapRawEmail): BaseContent {
    const attachments = raw.attachments.length
      ? `\n\nAttachments: ${raw.attachments.join(', ')}`
      : '';
    return {
      title: raw.subject || '(No Subject)',
      body: `${raw.text}${attachments}`.trim().slice(0, MAX_FILE_TEXT_LENGTH),
      source: this.sourceOf(raw),
      metadata: {
        from: raw.from.map(formatAddress).join(', '),
        to: raw.to.map(formatAddress).join(', '),
        cc: raw.cc.map(formatAddress).join(', '),
        folder: raw.folder,
        messageId: raw.messageId,
        inReplyTo: raw.inReplyTo,
        hasAttachments: raw.attachments.length > 0,
        attachmentCount: raw.attachments.length,
        truncated: raw.truncated,
      },
      identities: [
        ...identitiesOf(raw.from, 'sender'),
        ...identitiesOf(raw.to, 'recipient'),
        ...identitiesOf(raw.cc, 'recipient'),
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

  private async start(): Promise<ImapTaskResult> {
    const all = await this.withSession((session) => {
      return session.listFolders();
    });
    const folders = this.foldersToIndex(all);

    // Mail in folders that were deleted, renamed or are skipped now
    const gone = [...(await this.getKnownExternalIds(ID_PREFIX))].filter(
      (id) => {
        return !folders.some((folder) => {
          return id.startsWith(folderPrefix(folder.path));
        });
      },
    );
    this.logger?.logWithContext(
      imapLogs.foldersListed.replace({ folderCount: folders.length }),
      this.logContext('start'),
    );
    return new ImapTaskResult({
      output: gone.map((id) => {
        return new BaseTaskOutput({ code: 200, id, deleted: true });
      }),
      tasks: folders.map((folder) => {
        return new ImapTask('listFolder', { folder: folder.path });
      }),
    });
  }

  /**
   * The folders named in the settings, or else every folder but the
   * skipped ones. When the server has an All Mail folder (Gmail), its other
   * folders are labels on the same messages, so only All Mail is read.
   */
  private foldersToIndex(all: ImapFolder[]): ImapFolder[] {
    const selectable = all.filter(({ selectable }) => {
      return selectable;
    });
    if (this.chosenFolders.length > 0) {
      const missing = this.chosenFolders.filter((name) => {
        return !selectable.some(({ path }) => {
          return path.toLowerCase() === name.toLowerCase();
        });
      });
      if (missing.length > 0) {
        throw new Error(`The mailbox has no folder ${missing.join(', ')}`);
      }
      return selectable.filter(({ path }) => {
        return this.chosenFolders.some((name) => {
          return name.toLowerCase() === path.toLowerCase();
        });
      });
    }
    const allMail = selectable.find(({ specialUse }) => {
      return specialUse === '\\All';
    });
    if (allMail) {
      return [allMail];
    }
    return selectable.filter(({ specialUse }) => {
      return (
        !SKIPPED_SPECIAL_USE.includes(specialUse ?? '') &&
        !VIEW_SPECIAL_USE.includes(specialUse ?? '')
      );
    });
  }

  /** Compares a folder's UIDs with the saved ids, a folder at a time. */
  private async listFolder(folder: string): Promise<ImapTaskResult> {
    const listing = await this.withSession((session) => {
      return session.folderUids(folder);
    });
    // Deleted since start listed it; the next sync removes its mail
    if (!listing) {
      return new ImapTaskResult();
    }
    const { uidValidity, uids } = listing;
    const known = await this.getKnownExternalIds(folderPrefix(folder));
    const current = new Set(
      uids.map((uid) => {
        return messageId(folder, uidValidity, uid);
      }),
    );
    const gone = [...known].filter((id) => {
      return !current.has(id);
    });
    const fresh = uids.filter((uid) => {
      return (
        this.forceRefetch || !known.has(messageId(folder, uidValidity, uid))
      );
    });
    // Newest first, so recent mail is searchable soonest
    fresh.sort((a, b) => {
      return b - a;
    });

    this.logger?.logWithContext(
      imapLogs.folderCompared.replace({
        folder,
        messageCount: uids.length,
        newCount: fresh.length,
        deletedCount: gone.length,
      }),
      this.logContext('listFolder'),
    );
    const tasks: ImapTask[] = [];
    for (let start = 0; start < fresh.length; start += MESSAGES_PER_TASK) {
      tasks.push(
        new ImapTask('readMessages', {
          folder,
          uidValidity,
          uids: fresh.slice(start, start + MESSAGES_PER_TASK),
        }),
      );
    }
    return new ImapTaskResult({
      output: gone.map((id) => {
        return new BaseTaskOutput({ code: 200, id, deleted: true });
      }),
      tasks,
    });
  }

  private async readMessages(
    folder: string,
    uidValidity: string,
    uids: number[],
  ): Promise<ImapTaskResult> {
    const fetched = await this.withSession((session) => {
      return session.fetchSources(folder, uids, MAX_MESSAGE_BYTES);
    });
    // The folder is gone, or was renumbered since it was listed: the next
    // sync lists it again
    if (!fetched || fetched.uidValidity !== uidValidity) {
      return new ImapTaskResult();
    }

    const output: BaseTaskOutput[] = [];
    for (const message of fetched.messages) {
      const id = messageId(folder, uidValidity, message.uid);
      let raw: ImapRawEmail;
      try {
        const parsed = await simpleParser(message.source ?? Buffer.alloc(0), {
          skipImageLinks: true,
          skipTextToHtml: true,
          skipTextLinks: true,
        });
        const text =
          parsed.text?.trim() ||
          (typeof parsed.html === 'string' ? htmlToText(parsed.html) : '');
        raw = {
          folder,
          uidValidity,
          uid: message.uid,
          messageId: parsed.messageId ?? null,
          subject: parsed.subject ?? null,
          text,
          from: addressesOf(parsed.from),
          to: addressesOf(parsed.to),
          cc: addressesOf(parsed.cc),
          date: parsed.date ?? message.internalDate,
          inReplyTo: parsed.inReplyTo ?? null,
          attachments: (parsed.attachments ?? [])
            .map(({ filename }) => {
              return filename;
            })
            .filter((name): name is string => {
              return Boolean(name);
            }),
          truncated: message.size !== null && message.size > MAX_MESSAGE_BYTES,
        };
      } catch (error) {
        // Saved anyway, without its text, so it isn't read on every sync
        this.logger?.warnWithContext(
          imapLogs.messageUnreadable.replace({
            uid: message.uid,
            folder,
            error: error instanceof Error ? error.message : String(error),
          }),
          this.logContext('readMessages'),
        );
        raw = {
          folder,
          uidValidity,
          uid: message.uid,
          messageId: null,
          subject: null,
          text: '',
          from: [],
          to: [],
          cc: [],
          date: message.internalDate,
          inReplyTo: null,
          attachments: [],
          truncated: false,
        };
      }
      const content = this.toContent(raw);
      output.push(
        new BaseTaskOutput({
          code: 200,
          id,
          timestamp: raw.date,
          content,
          searchableText: this.toSearchableText(content),
        }),
      );
    }
    return new ImapTaskResult({ output });
  }

  private sourceOf(raw: ImapRawEmail): string {
    if (this.webmailUrl) {
      return this.webmailUrl;
    }
    // An IMAP URL (RFC 5092), which mail apps can open
    const user = encodeURIComponent(this.login.username);
    const path = raw.folder.split('/').map(encodeURIComponent).join('/');
    return `imap://${user}@${this.login.host}/${path};UIDVALIDITY=${raw.uidValidity}/;UID=${raw.uid}`;
  }

  private async withSession<T>(
    use: (session: ImapSession) => Promise<T>,
  ): Promise<T> {
    const session = await openSession(this.login);
    try {
      return await use(session);
    } finally {
      await session.close();
    }
  }

  private logContext(method: string) {
    return {
      module: ImapIntegration.name,
      method,
      userIntegrationId: this.userIntegrationId,
    };
  }
}

// The folder is encoded, so one folder's prefix never starts another's
function folderPrefix(folder: string): string {
  return `${ID_PREFIX}${encodeURIComponent(folder)}:`;
}

function messageId(folder: string, uidValidity: string, uid: number): string {
  return `${folderPrefix(folder)}${uidValidity}:${uid}`;
}

function addressesOf(
  field: AddressObject | AddressObject[] | undefined,
): ImapAddress[] {
  const objects = Array.isArray(field) ? field : field ? [field] : [];
  return objects.flatMap(({ value }) => {
    return value.flatMap((entry) => {
      // A group's members are listed under it
      const people = entry.group?.length ? entry.group : [entry];
      return people.map((person) => {
        return {
          name: person.name?.trim() || null,
          email: person.address?.trim().toLowerCase() || null,
        };
      });
    });
  });
}

function formatAddress(address: ImapAddress): string {
  const { name, email } = address;
  return name && email && name.toLowerCase() !== email
    ? `${name} <${email}>`
    : email || name || '';
}

function identitiesOf(
  addresses: ImapAddress[],
  role: IdentityRole,
): Identity[] {
  return addresses.flatMap(({ email, name }) => {
    return [email, name?.toLowerCase()]
      .filter((value): value is string => {
        return Boolean(value);
      })
      .map((value) => {
        return { value, role };
      });
  });
}

export const integration: IntegrationExport = () => {
  return {
    // JSON imports widen string literals (authType, display)
    manifest: manifest as IntegrationManifest,
    Integration: ImapIntegration,
  };
};
