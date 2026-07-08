import * as path from 'path';
import * as dotenv from 'dotenv';

import {
  FtpIntegration,
  FtpAuthCredentials,
  FtpTask,
  FtpTaskPayload,
} from '../src/main';

dotenv.config({
  path: path.resolve(__dirname, '../.env'),
  override: true,
});

const runLiveTests = process.env.RUN_FTP_INTEGRATION_TESTS === 'true';
const describeLive = runLiveTests ? describe : describe.skip;

const requiredEnv = [
  'FTP_HOST',
  'FTP_USERNAME',
  'FTP_PASSWORD',
  'FTP_TEST_FILE_PATH',
];

function splitFilePath(fullPath: string): {
  directory: string;
  filename: string;
} {
  const normalized = fullPath.replace(/\/+/g, '/');
  const idx = normalized.lastIndexOf('/');
  // idx === 0 is a valid root-level path (e.g. "/test.txt") - only reject
  // when there's no slash at all, or the path ends in one (no filename).
  if (idx === -1 || idx === normalized.length - 1) {
    throw new Error(`Invalid FTP_TEST_FILE_PATH: ${fullPath}`);
  }

  return {
    directory: normalized.slice(0, idx) || '/',
    filename: normalized.slice(idx + 1),
  };
}

describeLive('FTP Integration (Real Server)', () => {
  let integration: FtpIntegration;

  beforeAll(async () => {
    for (const key of requiredEnv) {
      if (!process.env[key]) {
        throw new Error(
          `Missing required env var for FTP integration tests: ${key}`,
        );
      }
    }

    const credentials = new FtpAuthCredentials({
      host: process.env.FTP_HOST,
      port: parseInt(process.env.FTP_PORT || '21', 10),
      username: process.env.FTP_USERNAME,
      password: process.env.FTP_PASSWORD,
      baseLocation: process.env.FTP_BASE_LOCATION || '/',
      fileTypes: process.env.FTP_FILE_TYPES || '',
      recursive: process.env.FTP_RECURSIVE || 'true',
      secure: process.env.FTP_SECURE || 'false',
      maxDepth: parseInt(process.env.FTP_MAX_DEPTH || '8', 10),
      maxFileBytes: parseInt(process.env.FTP_MAX_FILE_BYTES || '5242880', 10),
    });

    integration = new FtpIntegration(credentials);
    await integration.initialize();
  });

  afterAll(async () => {
    await integration.shutdown();
  });

  it('validates FTP authentication', async () => {
    const isValid = await integration.validateAuthentication();
    expect(isValid).toBe(true);
  });

  it('start task delegates to listDirectory and returns only tasks', async () => {
    const result = await integration.runTask(
      new FtpTask('start', new FtpTaskPayload({})),
    );

    expect(result.output).toEqual([]);
    expect(Array.isArray(result.tasks)).toBe(true);

    if (result.tasks && result.tasks.length > 0) {
      expect(result.tasks[0]).toEqual(
        expect.objectContaining({
          type: expect.stringMatching(/listDirectory|downloadFile/),
          payload: expect.any(Object),
        }),
      );
    }
  });

  it('downloads a known file and emits persisted output contract', async () => {
    const filePath = process.env.FTP_TEST_FILE_PATH as string;
    const { directory, filename } = splitFilePath(filePath);

    const result = await integration.runTask(
      new FtpTask(
        'downloadFile',
        new FtpTaskPayload({
          path: directory,
          filename,
        }),
      ),
    );

    expect(result.tasks).toEqual([]);
    expect(result.output).toHaveLength(1);
    expect(result.output[0]).toEqual(
      expect.objectContaining({
        code: 200,
        id: filePath,
        content: expect.objectContaining({
          title: filename,
          source: filePath,
          body: expect.any(String),
        }),
        searchableText: expect.any(String),
      }),
    );
  });

  it('failed download does not emit persisted output rows', async () => {
    const missingPath =
      process.env.FTP_TEST_MISSING_FILE_PATH || '/definitely-missing-file.txt';
    const { directory, filename } = splitFilePath(missingPath);

    const result = await integration.runTask(
      new FtpTask(
        'downloadFile',
        new FtpTaskPayload({
          path: directory,
          filename,
        }),
      ),
    );

    expect(result.output).toEqual([]);
  });
});
