import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';

import { SmbIntegration, SmbTask, SmbTaskPayload } from '../src/main';
import { BaseTaskOutput } from '../../_base/main';

// Runs the integration against test/fake-smbclient.js, first on the PATH.

describe('SmbIntegration', () => {
  const originalPath = process.env.PATH;
  let workDirectory: string;
  let root: string;

  beforeEach(() => {
    workDirectory = mkdtempSync(join(tmpdir(), 'canknowpy-smb-test-'));
    root = join(workDirectory, 'share');
    mkdirSync(root);
    const client = join(workDirectory, 'smbclient');
    copyFileSync(join(__dirname, 'fake-smbclient.js'), client);
    chmodSync(client, 0o755);
    writeFileSync(join(workDirectory, 'root'), root);
    writeFileSync(join(workDirectory, 'calls'), '');
    process.env.PATH = `${workDirectory}:${originalPath}`;
  });

  afterEach(() => {
    process.env.PATH = originalPath;
    rmSync(workDirectory, { recursive: true, force: true });
  });

  function addFile(path: string, content = 'some text'): void {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }

  function smb(
    credentials: Record<string, unknown> = {},
    knownIds: string[] = [],
  ): SmbIntegration {
    return new SmbIntegration(
      {
        host: 'nas',
        share: 'docs',
        username: 'canknowpy',
        password: 'p"a s$',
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
          knownIds.filter((id) => {
            return id.startsWith(prefix);
          }),
        );
      },
    );
  }

  /** Runs `start` and every task it leads to, like the poller. */
  async function sync(integration: SmbIntegration): Promise<BaseTaskOutput[]> {
    const outputs: BaseTaskOutput[] = [];
    const queue = [new SmbTask('start', new SmbTaskPayload({}))];
    while (queue.length > 0) {
      const result = await integration.runTask(queue.shift());
      outputs.push(...result.output);
      queue.push(...result.tasks);
    }
    return outputs;
  }

  function savedIds(outputs: BaseTaskOutput[]): string[] {
    return outputs
      .filter((output) => {
        return !output.deleted;
      })
      .map((output) => {
        return output.id;
      })
      .sort();
  }

  it('indexes the files in every directory', async () => {
    addFile('top.txt', 'hello');
    addFile('a b/ünï; x/file; one  two.txt', 'nested');

    const outputs = await sync(smb());

    expect(savedIds(outputs)).toEqual([
      '/a b/ünï; x/file; one  two.txt',
      '/top.txt',
    ]);
    const top = outputs.find((output) => {
      return output.id === '/top.txt';
    });
    expect(top).toMatchObject({
      code: 200,
      timestamp: expect.any(Date),
      searchableText: 'top.txt hello smb://nas/docs/top.txt',
      content: {
        title: 'top.txt',
        body: 'hello',
        source: 'smb://nas/docs/top.txt',
        metadata: { size: 5, mimeType: 'text/plain' },
      },
    });
  });

  it('reads names that are hard to parse', async () => {
    const names = [
      'NT_STATUS_OK.txt',
      'a name that is longer than thirty characters D.txt',
      'ends with N 12.txt',
    ];
    names.forEach((name) => {
      addFile(name);
    });

    const outputs = await sync(smb());

    expect(savedIds(outputs)).toEqual(
      names.map((name) => {
        return `/${name}`;
      }),
    );
  });

  it('removes files that are gone, but not ones it may not list', async () => {
    addFile('kept.txt');
    addFile('private/.denied');

    const outputs = await sync(
      smb({}, ['/kept.txt', '/gone.txt', '/gone/a.txt', '/private/b.txt']),
    );

    const deletedIds = outputs
      .filter((output) => {
        return output.deleted;
      })
      .map((output) => {
        return output.id;
      });
    expect(deletedIds).toEqual(['/gone.txt', '/gone/a.txt']);
  });

  it('keeps every saved file when the base directory lists empty', async () => {
    const outputs = await sync(smb({}, ['/a.pdf', '/b.txt', '/sub/c.md']));

    expect(outputs).toEqual([]);
  });

  it("fails instead of removing files when a listed line can't be read", async () => {
    addFile('kept.txt');
    addFile('.new-format');

    await expect(sync(smb({}, ['/kept.txt', '/report.txt']))).rejects.toThrow(
      "smbclient listed a line it can't read",
    );
  });

  it('fails instead of removing files when a listing is cut short', async () => {
    addFile('kept.txt');
    addFile('.cut-short');

    await expect(sync(smb({}, ['/kept.txt', '/other.txt']))).rejects.toThrow(
      "smbclient's listing is incomplete",
    );
  });

  it('skips recycle bins and files over the size limit', async () => {
    addFile('small.txt', 'ok');
    addFile('large.txt', 'far too large');
    addFile('#recycle/deleted.txt');

    const outputs = await sync(smb({ maxFileBytes: 5 }));

    expect(savedIds(outputs)).toEqual(['/small.txt']);
  });

  it('fails the sync when the login is refused', async () => {
    const integration = smb({ password: 'wrong' }, ['/kept.txt']);

    await expect(sync(integration)).rejects.toThrow('LOGON_FAILURE');
    await expect(integration.validateAuthentication()).resolves.toBe(false);
  });

  it("fails the sync when the base directory can't be listed", async () => {
    const integration = smb({ baseLocation: '/nope' }, ['/nope/kept.txt']);

    await expect(sync(integration)).rejects.toThrow('ACCESS_DENIED');
  });

  it('refuses a path that could run another command', async () => {
    const integration = smb({ baseLocation: '/x"\n!touch y' });

    await expect(sync(integration)).rejects.toThrow('Unsupported characters');
    expect(readFileSync(join(workDirectory, 'calls'), 'utf8')).toBe('');
  });

  it('keeps the password out of the arguments', async () => {
    await expect(
      smb({ share: '\\docs\\', domain: 'OFFICE' }).validateAuthentication(),
    ).resolves.toBe(true);

    const calls = readFileSync(join(workDirectory, 'calls'), 'utf8');
    expect(JSON.parse(calls).args).toEqual([
      '//nas/docs',
      '--port',
      '445',
      '--timeout',
      '30',
      '--workgroup',
      'OFFICE',
      '--user',
      'canknowpy',
    ]);
  });
});
