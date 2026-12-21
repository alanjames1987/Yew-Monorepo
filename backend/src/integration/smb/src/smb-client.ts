import { spawn } from 'child_process';
import { mkdtemp, readFile, rm } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';

import {
  FileServerDownload,
  FileServerEntry,
  FileServerUnavailableError,
  joinPath,
} from '../../_base/file-server';

// Everything goes through Samba's own `smbclient`. The JavaScript clients
// are missing signing or encryption, or are barely maintained.

export interface SmbConnection {
  host: string;
  port: number;
  share: string;
  username: string; // Empty connects as a guest
  password: string;
  domain: string;
}

const COMMAND_TIMEOUT_MS = 5 * 60 * 1000;

// Failures of the server or the login rather than of one file or directory
const UNAVAILABLE_PATTERN =
  /session setup failed|tree connect failed|do_connect: Connection|NT_STATUS_(LOGON_FAILURE|ACCOUNT_\w+|PASSWORD_\w+|BAD_NETWORK_NAME|CONNECTION_\w+|HOST_UNREACHABLE|IO_TIMEOUT|NETWORK_\w+|INVALID_NETWORK_RESPONSE)/;

// Folders that Windows and NAS systems keep for themselves. Their recycle
// bins would bring deleted files back into search.
const SYSTEM_DIRECTORIES = new Set([
  '$recycle.bin',
  'system volume information',
  '#recycle',
  '@recycle',
  '@eadir',
]);

// smbclient prints `  <name, padded to 30><attributes, 7 wide> <size>  <date>`
const ENTRY_PATTERN =
  /^ {2}(.+?) *(?<=^.{32,})(.{7}) +(\d+) {2}(\w{3} \w{3} [ \d]\d \d\d:\d\d:\d\d \d{4})$/;

/** Everything in a directory. Throws when any part of the listing failed. */
export async function listDirectory(
  connection: SmbConnection,
  path: string,
): Promise<FileServerEntry[]> {
  const output = await runCommand(
    connection,
    `ls ${quote(joinPath(path, '*'))}`,
  );
  return parseListing(output).filter((entry) => {
    return !(
      entry.type === 'directory' &&
      SYSTEM_DIRECTORIES.has(entry.name.toLowerCase())
    );
  });
}

/** One file, or null when it's larger than maxBytes or no longer there. */
export async function downloadFile(
  connection: SmbConnection,
  directory: string,
  filename: string,
  maxBytes: number,
): Promise<FileServerDownload | null> {
  const path = joinPath(directory, filename);
  const [entry] = parseListing(
    await runCommand(connection, `ls ${quote(path)}`),
  );
  if (!entry || entry.size > maxBytes) {
    return null;
  }

  const temporaryDirectory = await mkdtemp(join(tmpdir(), 'yew-smb-'));
  try {
    const target = join(temporaryDirectory, 'file');
    await runCommand(connection, `get ${quote(path)} ${quote(target)}`);
    return {
      bytes: await readFile(target),
      size: entry.size,
      modifiedAt: entry.modifiedAt,
    };
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
}

let installed: Promise<boolean> | null = null;

/** Whether this machine has smbclient. It can't change while we run. */
export function isSmbClientInstalled(): Promise<boolean> {
  installed ??= new Promise((resolve) => {
    const child = spawn('smbclient', ['--version'], { stdio: 'ignore' });
    child.on('error', () => {
      resolve(false);
    });
    child.on('close', (code) => {
      resolve(code === 0);
    });
  });
  return installed;
}

/**
 * Runs exactly one command. smbclient carries on after a command fails and
 * can still exit with 0, so several in one session could, for example, list
 * the wrong directory after a failed `cd`. Any error in its output fails.
 */
async function runCommand(
  connection: SmbConnection,
  command: string,
): Promise<string> {
  const { exitCode, output } = await spawnSmbClient(connection, command);
  const failure = output.split('\n').find((line) => {
    // Not a listed or downloaded file with an error's name
    return (
      /NT_STATUS_\w+/.test(line) &&
      !line.startsWith('getting file ') &&
      !ENTRY_PATTERN.test(line)
    );
  });
  if (exitCode === 0 && !failure) {
    return output;
  }

  const message = (failure || output).trim() || `smbclient exited ${exitCode}`;
  if (UNAVAILABLE_PATTERN.test(message)) {
    throw new FileServerUnavailableError(message);
  }
  throw new Error(message);
}

function spawnSmbClient(
  connection: SmbConnection,
  command: string,
): Promise<{ exitCode: number | null; output: string }> {
  const args = [
    `//${connection.host}/${connection.share}`,
    '--port',
    String(connection.port),
    '--timeout',
    '30',
    ...(connection.domain ? ['--workgroup', connection.domain] : []),
    ...(connection.username
      ? ['--user', connection.username]
      : ['--no-pass', '--user', '%']),
  ];

  return new Promise((resolve, reject) => {
    const child = spawn('smbclient', args, {
      env: {
        PATH: process.env.PATH,
        HOME: tmpdir(),
        LC_ALL: 'C.UTF-8',
        TZ: 'UTC', // Listed dates are in local time
        // Not an argument: those are visible to every process
        ...(connection.username ? { PASSWD: connection.password } : {}),
      },
      timeout: COMMAND_TIMEOUT_MS,
    });
    const chunks: Buffer[] = [];
    child.stdout.on('data', (chunk: Buffer) => {
      chunks.push(chunk);
    });
    child.stderr.on('data', (chunk: Buffer) => {
      chunks.push(chunk);
    });
    child.on('error', reject);
    child.on('close', (exitCode) => {
      resolve({ exitCode, output: Buffer.concat(chunks).toString('utf8') });
    });
    child.stdin.on('error', () => {
      // It exits without reading its input when it can't connect
    });
    // Through stdin, because -c splits on ";", even inside quotes
    child.stdin.end(`${command}\n`);
  });
}

/** smbclient has no way to escape these, and a newline starts a command. */
function quote(path: string): string {
  if (/["\u0000-\u001f]/.test(path)) {
    throw new Error(`Unsupported characters in path: ${JSON.stringify(path)}`);
  }
  return `"${path}"`;
}

function parseListing(output: string): FileServerEntry[] {
  return output
    .split('\n')
    .map((line) => {
      return ENTRY_PATTERN.exec(line);
    })
    .filter((match) => {
      return match && match[1] !== '.' && match[1] !== '..';
    })
    .map(([, name, attributes, size, date]): FileServerEntry => {
      return {
        name,
        type: attributes.includes('D') ? 'directory' : 'file',
        size: Number(size),
        modifiedAt: new Date(`${date} UTC`),
      };
    });
}
