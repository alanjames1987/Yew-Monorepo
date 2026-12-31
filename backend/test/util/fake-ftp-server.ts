import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { FtpSrv, GeneralError } from 'ftp-srv';

// A real, disposable FTP server for e2e tests - ftp-srv, not a mock, so
// the FTP integration's basic-ftp client exercises a real control
// connection, real LIST output, and a real passive-mode data connection
// (see the FTP passive-port investigation this was written to avoid
// depending on - plans/update_delete.md). Files live in a real temp
// directory on disk; write/delete them directly to simulate a source
// changing between polls. Mirrors fake-llm-server.ts's shape/conventions.

export const FAKE_FTP_USERNAME = 'canknowpy-test';
export const FAKE_FTP_PASSWORD = 'canknowpy-test-password';

export interface FakeFtpServer {
  host: string;
  port: number;
  username: string;
  password: string;
  baseLocation: string;
  writeFile(relativePath: string, content: string | Buffer): Promise<void>;
  removeFile(relativePath: string): Promise<void>;
  removeDirectory(relativePath: string): Promise<void>;
  close(): Promise<void>;
}

export async function startFakeFtpServer(): Promise<FakeFtpServer> {
  const rootDir = await fs.promises.mkdtemp(
    path.join(os.tmpdir(), 'canknowpy-ftp-test-'),
  );

  const server = new FtpSrv({
    url: 'ftp://127.0.0.1:0',
    pasv_url: '127.0.0.1',
    pasv_min: 30100,
    pasv_max: 30199,
    anonymous: false,
  });

  server.on('login', ({ username, password }, resolve, reject) => {
    if (username === FAKE_FTP_USERNAME && password === FAKE_FTP_PASSWORD) {
      resolve({ root: rootDir });
      return;
    }
    reject(new GeneralError('Invalid username or password', 401));
  });

  await server.listen();
  // Not part of ftp-srv's published type declarations, but it's the real
  // underlying net.Server it creates internally - reading the OS-assigned
  // port back out after listen() is the standard way to grab an ephemeral
  // port without a separate probe-then-bind step.
  const port = (server as any).server.address().port;

  return {
    host: '127.0.0.1',
    port,
    username: FAKE_FTP_USERNAME,
    password: FAKE_FTP_PASSWORD,
    baseLocation: '/',
    writeFile: async (relativePath: string, content: string | Buffer) => {
      const fullPath = path.join(rootDir, relativePath);
      await fs.promises.mkdir(path.dirname(fullPath), { recursive: true });
      await fs.promises.writeFile(fullPath, content, 'utf-8');
    },
    removeFile: async (relativePath: string) => {
      await fs.promises.unlink(path.join(rootDir, relativePath));
    },
    removeDirectory: async (relativePath: string) => {
      await fs.promises.rm(path.join(rootDir, relativePath), {
        recursive: true,
      });
    },
    close: async () => {
      await server.close();
      await fs.promises.rm(rootDir, { recursive: true, force: true });
    },
  };
}
