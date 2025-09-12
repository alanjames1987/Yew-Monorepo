// import assert from 'assert';
import * as path from 'path';

import * as dotenv from 'dotenv';

dotenv.config({
  path: path.resolve(__dirname, '../.env'),
  // override to get USER to work
  // otherwise the logged in system user will be used
  override: true,
});

import { FtpSource, FtpAuthCredentials } from '../src/main';

class Test {
  public source: FtpSource;

  constructor(credentials: FtpAuthCredentials) {
    this.source = new FtpSource(credentials);
  }

  async validateAuthentication() {
    return await this.source.validateAuthentication();
  }

  async runTask(task: any) {
    return await this.source.runTask(task);
  }
}

export async function test() {
  const host = process.env.HOST as string;
  const user = process.env.USER as string;
  const password = process.env.PASSWORD as string;
  const port = parseInt(process.env.PORT as string);

  const test = new Test({
    host,
    user,
    password,
    port,
  });

  // assert.equal(await test.validateAuthentication(), true);

  // // run a task to get a list of directories
  // const taskOutputGetDirectoryNames = await test.runTask({
  //   type: 'getDirectoryNames',
  //   payload: {
  //     path: '/',
  //   },
  // });

  // console.log(taskOutputGetDirectoryNames);

  // // run a task to get a list of files
  const taskOutputGetFileNames = await test.runTask({
    type: 'getFileNames',
    payload: {
      path: '/dir1',
    },
  });

  console.log(taskOutputGetFileNames);

  // run a task to download a file
  // const taskOutputDownloadFile = await test.runTask({
  //   type: 'downloadFile',
  //   payload: {
  //     path: '/dir1/file1.txt',
  //   },
  // });

  // console.log(taskOutputDownloadFile);

  await test.source.shutdown();
}

test();
