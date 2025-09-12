import * as path from 'path';
import * as dotenv from 'dotenv';

import { FtpSource, FtpAuthCredentials, FtpTask } from '../src/main';

dotenv.config({
  path: path.resolve(__dirname, '../.env'),
  // override to get USER to work
  // otherwise the logged in system user will be used
  override: true,
});

describe('FTP Integration', () => {
  let source: FtpSource;

  beforeAll(async () => {
    const credentials: FtpAuthCredentials = {
      host: process.env.HOST!,
      user: process.env.USER!,
      password: process.env.PASSWORD!,
      port: parseInt(process.env.PORT || '21', 10),
    };

    source = new FtpSource(credentials);

    await source.initialize();
  });

  afterAll(async () => {
    await source.shutdown();
  });

  it('should validate FTP authentication', async () => {
    const isValid = await source.validateAuthentication();
    expect(isValid).toBe(true);
  });

  it('should return a list of directory and file paths in a directory', async () => {
    const task = new FtpTask('getDirectoryList', {
      path: '/',
    });

    const result = await source.runTask(task);

    expect(result).toEqual({
      output: [],
      tasks: [
        {
          type: 'getDirectoryList',
          payload: {
            path: '/dir1',
          },
        },
        {
          type: 'getDirectoryList',
          payload: {
            path: '/dir2',
          },
        },
        {
          type: 'downloadFile',
          payload: {
            path: '/file1.txt',
          },
        },
        {
          type: 'downloadFile',
          payload: {
            path: '/file2.txt',
          },
        },
      ],
    });
  });

  it('should download a file from FTP server', async () => {
    const task = new FtpTask('downloadFile', {
      path: '/file1.txt',
    });

    const result = await source.runTask(task);

    expect(result).toEqual({
      output: [
        {
          code: 200,
          name: 'file1.txt',
          content: 'This is a testing file.',
        },
      ],
      tasks: [],
    });
  });

  it('should have a 404 error when downloading a missing file from FTP server', async () => {
    const task = new FtpTask('downloadFile', {
      path: '/404.txt',
    });

    const result = await source.runTask(task);

    expect(result).toEqual({
      output: [
        {
          code: 404,
          name: '404.txt',
          content: '',
        },
      ],
      tasks: [],
    });
  });
});
