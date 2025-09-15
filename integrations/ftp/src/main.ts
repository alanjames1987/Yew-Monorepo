// Node libraries
import path from 'path';
import { PassThrough } from 'stream';

// Third-party libraries
import { Client, FileInfo } from 'basic-ftp';

// Internal libraries
import {
  BaseIntegration,
  BaseAuthCredentials,
  BaseTask,
  BaseTaskOutput,
  BaseTaskResult,
} from '../../_base/main';

// TODO: get these values from a config file
const MAX_FILE_SIZE = 1024 * 1024 * 5; // 5 MB
const ALLOWED_EXTENSIONS = ['.txt', '.md', '.csv'];

export type FtpTaskType = 'getDirectoryList' | 'downloadFile';

export class FtpTaskPayload {
  path: string;

  constructor(config: FtpTaskPayload) {
    this.path = '';

    const { path } = config || {};

    if (path) {
      this.path = path;
    }
  }
}

export class FtpTask extends BaseTask {
  type: FtpTaskType;
  payload: FtpTaskPayload;

  constructor(type: FtpTaskType, payload: FtpTaskPayload) {
    super({ type, payload });
    this.type = type;
    this.payload = payload;
  }
}

export class FtpTaskOutput extends BaseTaskOutput {}

export class FtpTaskResult extends BaseTaskResult {
  output: FtpTaskOutput[];
  tasks?: FtpTask[];

  constructor(config?: FtpTaskResult) {
    super();
    this.output = config?.output || [];
    this.tasks = config?.tasks || [];
  }
}

export class FtpAuthCredentials extends BaseAuthCredentials {
  host: string;
  user: string;
  password: string;
  port: number;

  constructor(credentials: FtpAuthCredentials) {
    super();

    const { host, user, password, port } = credentials;

    this.host = host;
    this.user = user;
    this.password = password;
    this.port = port;
  }
}

export class FtpIntegration extends BaseIntegration {
  private client: Client | null;

  constructor(credentials: FtpAuthCredentials) {
    super(credentials);
    this.client = null;
  }

  // TODO: should this try catch?
  public async initialize(): Promise<void> {
    this.client = new Client();

    await this.client.access({
      host: this.getCredential('host') as string,
      port: Number(this.getCredential('port') || '21') as number,
      user: this.getCredential('user') as string,
      password: this.getCredential('password') as string,
      secure: false,
    });
  }

  public async validateAuthentication(): Promise<boolean> {
    try {
      // make a call to the FTP server to test the connection
      await this.client!.list('/');
      return true;
    } catch (err) {
      // TODO: add logging
      return false;
    }
  }

  // based on the type of task being run return different data
  // also return a set of other tasks to run
  // with FTP this would be the contents of a file
  // a list of files to get contents of
  // or a list of directories to get files from
  public async runTask(task: FtpTask): Promise<any> {
    const output: any[] = [];
    const tasks: FtpTask[] = [];

    // determine what type of task to run
    if (task.type === 'getDirectoryList') {
      const paths = await this.getDirectoryList(task.payload.path);

      if (paths.directoryNames.length == 0 && paths.fileNames.length == 0) {
        return null;
      }

      // create a task for each directory
      for (const path of paths.directoryNames) {
        tasks.push(
          new FtpTask('getDirectoryList', {
            path,
          }),
        );
      }

      // create a task for each file
      for (const path of paths.fileNames) {
        // TODO: consider adding createdAt and other dates
        tasks.push(
          new FtpTask('downloadFile', {
            path,
          }),
        );
      }
    } else if (task.type === 'downloadFile') {
      const fileContents = await this.downloadFile(task.payload.path);

      const fileName = path.basename(task.payload.path);

      if (!fileContents) {
        output.push({
          code: 404,
          name: fileName,
          content: '',
        });
      } else {
        output.push({
          code: 200,
          name: fileName,
          content: fileContents.toString('utf-8').trim(),
        });
      }
    }
        // TODO: consider adding createdAt and other dates

    return new FtpTaskResult({
      output,
      tasks,
    });
  }

  // given a path use the client to get a list of directories and files
  private async getDirectoryList(directory: string): Promise<{
    directoryNames: string[];
    fileNames: string[];
  }> {
    const items = await this.client!.list(directory);

    if (!items) {
      return {
        directoryNames: [],
        fileNames: [],
      };
    }

    const directoryNames = items
      .filter((item) => {
        // 2 is a directory
        return item.type === 2;
      })
      .map((item) => {
        // concatenate the path to the directory name
        // to get the full path
        return directory + item.name;
      });

    const fileNames = items
      .filter((item) => {
        // 1 is a file
        return item.type === 1;
      })
      .map((item) => {
        // concatenate the path to the file name
        // to get the full path
        return directory + item.name;
      });

    return {
      directoryNames,
      fileNames,
    };
  }

  // given a path use the client to download the file
  // parsing will come in a next step
  private async downloadFile(filePath: string): Promise<Buffer | null> {
    const directory = path.dirname(filePath);
    const fileName = path.basename(filePath);

    // check if the file still exists on the FTP server
    const files: FileInfo[] | undefined = await this.client!.list(directory);

    if (!files) {
      return null;
    }

    const file = files.find((f) => f.name === fileName);

    if (!file) {
      // TODO: add better logging that better logs an error
      // console.warn(`[FTP] File not found on server: ${filePath}`);
      return null;
    }

    const ext = path.extname(file.name).toLowerCase();

    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      // TODO: add better logging that better logs an error
      // console.warn(`[FTP] Unsupported file extension: ${ext}`);
      return null;
    }

    if (file.size > MAX_FILE_SIZE) {
      // TODO: add better logging that better logs an error
      // console.warn(`[FTP] File too large: ${file.size} bytes`);
      return null;
    }

    // create a Buffer array to hold the chunks of file data as they stream in
    const chunks: Buffer[] = [];

    // create a PassThrough stream that lets us listen for incoming data
    const stream = new PassThrough();

    // as data comes in from the FTP server
    // store each chunk in the Buffer array
    stream.on('data', (chunk) => {
      chunks.push(chunk);
    });

    // start client downloading the file
    // the client passes the file chunks to the stream
    // which pushes them into the Buffer array
    // in the end the Buffer array is the file
    await this.client!.downloadTo(stream, path.join(directory, fileName));

    // combine all the chunks into one complete Buffer
    return Buffer.concat(chunks);
  }

  public async shutdown(): Promise<void> {
    if (!this.client || this.client.closed) {
      return;
    }
    this.client.close();
  }
}
