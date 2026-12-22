import { OutlookIntegration, OutlookTask } from '../src/main';
import { ContentState } from '../../_base/main';

// A mailbox answering like Microsoft Graph's API reference

const GRAPH = 'https://graph.microsoft.com/v1.0';

const message = (id: string, subject: string, changeKey = 'k1') => {
  return {
    id,
    subject,
    changeKey,
    body: { contentType: 'html', content: `<p>About <b>${subject}</b></p>` },
    from: { emailAddress: { name: 'Ada L', address: 'Ada@Example.com' } },
    toRecipients: [
      { emailAddress: { name: 'Bob', address: 'bob@example.com' } },
    ],
    ccRecipients: [],
    receivedDateTime: '2026-12-20T10:00:00Z',
    webLink: `https://outlook.office365.com/owa/?ItemID=${id}`,
    conversationId: 'c1',
  };
};

describe('OutlookIntegration', () => {
  let folders: {
    id: string;
    displayName: string;
    childFolderCount: number;
    parent?: string;
  }[];
  let changes: Record<string, unknown[]>;
  let expired: boolean;
  let saved: Map<string, ContentState>;
  let syncState: Record<string, unknown>;

  beforeEach(() => {
    folders = [
      { id: 'inbox-id', displayName: 'Inbox', childFolderCount: 1 },
      {
        id: 'projects-id',
        displayName: 'Projects',
        childFolderCount: 0,
        parent: 'inbox-id',
      },
      { id: 'deleted-id', displayName: 'Deleted Items', childFolderCount: 1 },
      // A folder deleted in Outlook
      {
        id: 'old-id',
        displayName: 'Old Project',
        childFolderCount: 0,
        parent: 'deleted-id',
      },
    ];
    changes = {
      'inbox-id': [message('m1', 'Budget'), message('m2', 'Lunch')],
      'projects-id': [message('m3', 'Launch')],
      'deleted-id': [message('m4', 'Trash')],
      'old-id': [message('m5', 'Deleted folder')],
    };
    expired = false;
    saved = new Map();
    syncState = {};
    jest.spyOn(global, 'fetch').mockImplementation(async (input) => {
      const url = new URL(String(input));
      const path = url.pathname.replace('/v1.0', '');
      const wellKnown: Record<string, string> = {
        '/me/mailFolders/deleteditems': 'deleted-id',
      };
      if (wellKnown[path]) {
        return Response.json({ id: wellKnown[path] });
      }
      if (/^\/me\/mailFolders\/(junkemail|drafts|outbox|inbox)$/.test(path)) {
        return Response.json(
          { error: { code: 'ErrorItemNotFound' } },
          { status: 404 },
        );
      }
      if (path === '/me/mailFolders') {
        return Response.json({
          value: folders.filter(({ parent }) => !parent),
        });
      }
      const children = /^\/me\/mailFolders\/(.+)\/childFolders$/.exec(path);
      if (children) {
        return Response.json({
          value: folders.filter(({ parent }) => parent === children[1]),
        });
      }
      const delta = /^\/me\/mailFolders\/(.+)\/messages\/delta$/.exec(path);
      if (url.searchParams.get('$deltatoken') && expired) {
        return Response.json(
          { error: { code: 'SyncStateNotFound' } },
          { status: 410 },
        );
      }
      const folder = delta[1];
      const page = Number(url.searchParams.get('page') ?? 0);
      // One message a page, and a delta link with only the later changes
      const items = url.searchParams.get('$deltatoken')
        ? changes[folder]
        : (changes[folder] ?? []);
      const next =
        page + 1 < items.length
          ? `${GRAPH}/me/mailFolders/${folder}/messages/delta?page=${page + 1}${url.searchParams.get('$deltatoken') ? '&$deltatoken=t' : ''}`
          : undefined;
      return Response.json({
        value: items.slice(page, page + 1),
        ...(next
          ? { '@odata.nextLink': next }
          : {
              '@odata.deltaLink': `${GRAPH}/me/mailFolders/${folder}/messages/delta?$deltatoken=t`,
            }),
      });
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  async function sync() {
    const outcomes: string[] = [];
    const queue = [new OutlookTask('start')];
    while (queue.length > 0) {
      const result = await new OutlookIntegration(
        {
          accessToken: 'token',
          refreshToken: 'refresh',
          __syncState: { ...syncState },
        },
        undefined,
        undefined,
        'user-integration-1',
        undefined,
        async (ids) => {
          return new Map(
            [...saved].filter(([id]) => {
              return ids.includes(id);
            }),
          );
        },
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
      Object.assign(syncState, result.syncState ?? {});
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

  it('indexes every folder but the skipped ones, page by page', async () => {
    await expect(sync()).resolves.toEqual([
      'saved outlook:inbox-id:m1',
      'saved outlook:inbox-id:m2',
      'saved outlook:projects-id:m3',
    ]);
    expect(saved.get('outlook:inbox-id:m1').content).toMatchObject({
      title: 'Budget',
      body: 'About Budget',
      metadata: {
        from: 'Ada L <Ada@Example.com>',
        to: 'Bob <bob@example.com>',
      },
      identities: [
        { value: 'ada@example.com', role: 'sender' },
        { value: 'ada l', role: 'sender' },
        { value: 'bob@example.com', role: 'recipient' },
        { value: 'bob', role: 'recipient' },
      ],
    });
    expect(syncState['folder:inbox-id']).toContain('$deltatoken=t');
  });

  it('applies the changes a delta link reports', async () => {
    await sync();
    changes = {
      'inbox-id': [
        message('m1', 'Budget v2', 'k2'),
        { id: 'm2', '@removed': { reason: 'deleted' } },
      ],
      'projects-id': [],
    };

    await expect(sync()).resolves.toEqual([
      'removed outlook:inbox-id:m2',
      'saved outlook:inbox-id:m1',
    ]);
  });

  it('lists a folder again when its delta link has expired, saving only changes', async () => {
    await sync();
    expired = true;
    changes['inbox-id'][1] = message('m2', 'Lunch moved', 'k2');

    await expect(sync()).resolves.toEqual(['saved outlook:inbox-id:m2']);
  });

  it('removes the mail of a deleted folder', async () => {
    await sync();
    folders = folders.filter(({ id }) => id !== 'projects-id');
    folders[0].childFolderCount = 0;

    await expect(sync()).resolves.toEqual(['removed outlook:projects-id:m3']);
    expect(syncState['folder:projects-id']).toBeNull();
  });
});
