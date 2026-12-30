import { ImapIntegration, ImapTask } from '../src/main';
import { ContentState } from '../../_base/main';
import { ImapFolder, ImapLogin, openSession } from '../src/session';

// A mail server holding folders of raw messages. A real Dovecot is tried
// in the README's steps.

jest.mock('../src/session', () => {
  return { openSession: jest.fn() };
});

interface FakeFolder {
  specialUse?: string;
  noselect?: boolean;
  uidValidity: string;
  messages: Record<number, string>;
}

const email = (subject: string, extra = '') => {
  return [
    'From: "Ada L" <Ada@Example.com>',
    'To: Bob <bob@example.com>, carol@example.com',
    'Cc: Team: dan@example.com, Eve <eve@example.com>;',
    `Subject: ${subject}`,
    'Date: Mon, 21 Dec 2026 10:00:00 +0000',
    `Message-ID: <${subject.replace(/\W/g, '')}@example.com>`,
    extra,
    'Content-Type: text/plain; charset=utf-8',
    '',
    `About ${subject}.`,
  ]
    .filter(Boolean)
    .join('\r\n');
};

const htmlWithAttachment = [
  'From: ada@example.com',
  'To: bob@example.com',
  'Subject: Quarterly report',
  'Message-ID: <report@example.com>',
  'MIME-Version: 1.0',
  'Content-Type: multipart/mixed; boundary="b1"',
  '',
  '--b1',
  'Content-Type: text/html; charset=utf-8',
  '',
  '<p>The <b>numbers</b> are in.</p>',
  '--b1',
  'Content-Type: application/pdf; name="q4.pdf"',
  'Content-Disposition: attachment; filename="q4.pdf"',
  'Content-Transfer-Encoding: base64',
  '',
  'JVBERi0xLjQK',
  '--b1--',
].join('\r\n');

describe('ImapIntegration', () => {
  let server: Record<string, FakeFolder>;
  let logins: ImapLogin[];
  let fetched: number[];
  let saved: Map<string, ContentState>;

  beforeEach(() => {
    server = {
      INBOX: {
        uidValidity: '100',
        messages: { 1: email('Budget'), 2: htmlWithAttachment },
      },
      'Work/Projects': {
        uidValidity: '200',
        messages: { 7: email('Launch') },
      },
      Trash: {
        specialUse: '\\Trash',
        uidValidity: '300',
        messages: { 1: email('Old') },
      },
      Junk: { specialUse: '\\Junk', uidValidity: '400', messages: {} },
      Work: { noselect: true, uidValidity: '0', messages: {} },
    };
    logins = [];
    fetched = [];
    saved = new Map();
    (openSession as jest.Mock).mockImplementation(async (login: ImapLogin) => {
      logins.push(login);
      return {
        async listFolders(): Promise<ImapFolder[]> {
          return Object.entries(server).map(([path, folder]) => {
            return {
              path,
              specialUse: folder.specialUse ?? null,
              selectable: !folder.noselect,
            };
          });
        },
        async folderUids(path: string) {
          const folder = server[path];
          return folder
            ? {
                uidValidity: folder.uidValidity,
                uids: Object.keys(folder.messages).map(Number),
              }
            : null;
        },
        async fetchSources(path: string, uids: number[], maxBytes: number) {
          const folder = server[path];
          if (!folder) {
            return null;
          }
          fetched.push(...uids);
          return {
            uidValidity: folder.uidValidity,
            messages: uids
              .filter((uid) => {
                return folder.messages[uid] !== undefined;
              })
              .map((uid) => {
                const source = Buffer.from(folder.messages[uid]);
                return {
                  uid,
                  source: source.subarray(0, maxBytes),
                  internalDate: new Date('2026-12-21T10:05:00Z'),
                  size: source.length,
                };
              }),
          };
        },
        async close() {},
      };
    });
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  async function sync(credentials: Record<string, unknown> = {}) {
    const outcomes: string[] = [];
    const queue = [new ImapTask('start')];
    while (queue.length > 0) {
      const result = await new ImapIntegration(
        {
          host: ' imap.example.com ',
          username: 'ada@example.com',
          password: 'app-password',
          ...credentials,
        },
        undefined,
        undefined,
        'user-integration-1',
        undefined,
        undefined,
        undefined,
        async (prefix) => {
          return new Set(
            [...saved.keys()].filter((id) => {
              return id.startsWith(prefix);
            }),
          );
        },
      ).runTask(queue.shift());
      queue.push(...result.tasks);
      result.output.forEach((output) => {
        outcomes.push(`${output.deleted ? 'removed' : 'saved'} ${output.id}`);
        if (output.deleted) {
          saved.delete(output.id);
          return;
        }
        saved.set(output.id, {
          externalId: output.id,
          externalTimestamp: output.timestamp,
          createdAt: null,
          content: { ...output.content },
        });
      });
    }
    return outcomes.sort();
  }

  it('indexes every folder but Trash, Junk and Drafts', async () => {
    await expect(sync()).resolves.toEqual([
      'saved imap:INBOX:100:1',
      'saved imap:INBOX:100:2',
      'saved imap:Work%2FProjects:200:7',
    ]);
    expect(logins[0]).toEqual({
      host: 'imap.example.com',
      port: 993,
      username: 'ada@example.com',
      password: 'app-password',
    });
  });

  it('reads the sender, recipients, groups and text of a message', async () => {
    await sync();

    expect(saved.get('imap:INBOX:100:1').content).toMatchObject({
      title: 'Budget',
      body: 'About Budget.',
      source:
        'imap://ada%40example.com@imap.example.com/INBOX;UIDVALIDITY=100/;UID=1',
      metadata: {
        from: 'Ada L <ada@example.com>',
        to: 'Bob <bob@example.com>, carol@example.com',
        cc: 'dan@example.com, Eve <eve@example.com>',
        folder: 'INBOX',
        messageId: '<Budget@example.com>',
        hasAttachments: false,
      },
      identities: [
        { value: 'ada@example.com', role: 'sender' },
        { value: 'ada l', role: 'sender' },
        { value: 'bob@example.com', role: 'recipient' },
        { value: 'bob', role: 'recipient' },
        { value: 'carol@example.com', role: 'recipient' },
        { value: 'dan@example.com', role: 'recipient' },
        { value: 'eve@example.com', role: 'recipient' },
        { value: 'eve', role: 'recipient' },
      ],
    });
    expect(saved.get('imap:INBOX:100:1').externalTimestamp).toEqual(
      new Date('2026-12-21T10:00:00Z'),
    );
  });

  it('turns HTML into text and lists attachments by name', async () => {
    await sync();

    expect(saved.get('imap:INBOX:100:2').content).toMatchObject({
      title: 'Quarterly report',
      body: 'The numbers are in.\n\nAttachments: q4.pdf',
      metadata: { hasAttachments: true, attachmentCount: 1 },
    });
  });

  it('reads only new messages and removes deleted ones', async () => {
    await sync();
    fetched = [];
    delete server.INBOX.messages[1];
    server.INBOX.messages[3] = email('Lunch');

    await expect(sync()).resolves.toEqual([
      'removed imap:INBOX:100:1',
      'saved imap:INBOX:100:3',
    ]);
    expect(fetched).toEqual([3]);
  });

  it('reads a renumbered folder again from the start', async () => {
    await sync();
    server.INBOX.uidValidity = '101';

    await expect(sync()).resolves.toEqual([
      'removed imap:INBOX:100:1',
      'removed imap:INBOX:100:2',
      'saved imap:INBOX:101:1',
      'saved imap:INBOX:101:2',
    ]);
  });

  it('treats a moved message as removed from one folder and new in another', async () => {
    await sync();
    delete server.INBOX.messages[1];
    server['Work/Projects'].messages[8] = email('Budget');

    await expect(sync()).resolves.toEqual([
      'removed imap:INBOX:100:1',
      'saved imap:Work%2FProjects:200:8',
    ]);
  });

  it('removes the mail of a deleted folder', async () => {
    await sync();
    delete server['Work/Projects'];

    await expect(sync()).resolves.toEqual([
      'removed imap:Work%2FProjects:200:7',
    ]);
  });

  it('reads only All Mail when the server has it, as Gmail does', async () => {
    server['[Gmail]/All Mail'] = {
      specialUse: '\\All',
      uidValidity: '9',
      messages: { 1: email('Budget'), 7: email('Launch') },
    };
    server['[Gmail]/Starred'] = {
      specialUse: '\\Flagged',
      uidValidity: '10',
      messages: { 1: email('Budget') },
    };

    await expect(sync()).resolves.toEqual([
      'saved imap:%5BGmail%5D%2FAll%20Mail:9:1',
      'saved imap:%5BGmail%5D%2FAll%20Mail:9:7',
    ]);
  });

  it('reads only the folders named in the settings', async () => {
    await expect(sync({ folders: 'inbox' })).resolves.toEqual([
      'saved imap:INBOX:100:1',
      'saved imap:INBOX:100:2',
    ]);
    await expect(sync({ folders: 'INBOX, Nope' })).rejects.toThrow(
      'The mailbox has no folder Nope',
    );
  });

  it('saves a message it cannot read, so it is not read on every sync', async () => {
    server.INBOX.messages[5] = '';

    await sync();
    expect(saved.get('imap:INBOX:100:5').content).toMatchObject({
      title: '(No Subject)',
    });
    fetched = [];
    await sync();
    expect(fetched).toEqual([]);
  });

  it('uses STARTTLS ports and links results to webmail when asked', async () => {
    await sync({ port: '143', webmailUrl: 'https://app.fastmail.com' });

    expect(logins[0].port).toBe(143);
    expect(saved.get('imap:INBOX:100:1').content.source).toBe(
      'https://app.fastmail.com',
    );
  });

  it('skips a batch when the folder was renumbered after it was listed', async () => {
    const integration = new ImapIntegration({
      host: 'imap.example.com',
      username: 'ada',
      password: 'p',
    });
    const result = await integration.runTask(
      new ImapTask('readMessages', {
        folder: 'INBOX',
        uidValidity: '99',
        uids: [1],
      }),
    );
    expect(result.output).toEqual([]);
  });
});
