import { ImapFlow } from 'imapflow';

export interface ImapLogin {
  host: string;
  port: number;
  username: string;
  password: string;
}

export interface ImapFolder {
  path: string;
  // RFC 6154: \All, \Archive, \Drafts, \Flagged, \Junk, \Sent, \Trash
  specialUse: string | null;
  selectable: boolean;
}

export interface ImapMessageSource {
  uid: number;
  source: Buffer | null;
  internalDate: Date | null;
  size: number | null;
}

/** What the integration asks of a mail server, one connection at a time. */
export interface ImapSession {
  listFolders(): Promise<ImapFolder[]>;
  // The folder's UIDVALIDITY and every message's UID in it
  folderUids(
    path: string,
  ): Promise<{ uidValidity: string; uids: number[] } | null>;
  // At most maxBytes of each message, which is where its text is
  fetchSources(
    path: string,
    uids: number[],
    maxBytes: number,
  ): Promise<{ uidValidity: string; messages: ImapMessageSource[] } | null>;
  close(): Promise<void>;
}

const TIMEOUT_MS = 60 * 1000;

/** Signs in over TLS on 993, and STARTTLS on any other port. */
export async function openSession(login: ImapLogin): Promise<ImapSession> {
  const client = new ImapFlow({
    host: login.host,
    port: login.port,
    secure: login.port === 993,
    doSTARTTLS: login.port === 993 ? undefined : true,
    auth: { user: login.username, pass: login.password },
    logger: false,
    disableAutoIdle: true,
    connectionTimeout: TIMEOUT_MS,
    greetingTimeout: TIMEOUT_MS,
    socketTimeout: 5 * TIMEOUT_MS,
  });
  // A dropped connection is an error event as well as a failed command
  client.on('error', () => {});
  await client.connect();

  const inFolder = async <T>(
    path: string,
    read: (uidValidity: string) => Promise<T>,
  ): Promise<T | null> => {
    let lock: { release: () => void };
    try {
      lock = await client.getMailboxLock(path, { readOnly: true });
    } catch (error) {
      // Deleted or renamed since the folders were listed
      if (
        /nonexistent|doesn't exist|does not exist|no such|not found/i.test(
          String((error as { responseText?: string }).responseText ?? error),
        )
      ) {
        return null;
      }
      throw error;
    }
    try {
      const mailbox = client.mailbox;
      const uidValidity = mailbox ? String(mailbox.uidValidity) : '';
      return await read(uidValidity);
    } finally {
      lock.release();
    }
  };

  return {
    async listFolders() {
      const folders = await client.list();
      return folders.map((folder) => {
        return {
          path: folder.path,
          specialUse: folder.specialUse ?? null,
          selectable: !folder.flags.has('\\Noselect'),
        };
      });
    },

    folderUids(path) {
      return inFolder(path, async (uidValidity) => {
        const mailbox = client.mailbox;
        const uids =
          mailbox && mailbox.exists > 0
            ? (await client.search({ all: true }, { uid: true })) || []
            : [];
        return { uidValidity, uids };
      });
    },

    fetchSources(path, uids, maxBytes) {
      return inFolder(path, async (uidValidity) => {
        const messages: ImapMessageSource[] = [];
        if (uids.length > 0) {
          for await (const message of client.fetch(
            uids.join(','),
            {
              uid: true,
              internalDate: true,
              size: true,
              source: { start: 0, maxLength: maxBytes },
            },
            { uid: true },
          )) {
            messages.push({
              uid: message.uid,
              source: message.source ?? null,
              internalDate: message.internalDate
                ? new Date(message.internalDate)
                : null,
              size: message.size ?? null,
            });
          }
        }
        return { uidValidity, messages };
      });
    },

    async close() {
      await client.logout().catch(() => {
        client.close();
      });
    },
  };
}
