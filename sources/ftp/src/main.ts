import { Client } from "basic-ftp";

import { BaseSource, BaseAuthCredentials, BaseTask, BaseTaskOutput } from "../../_base/main";

export type FtpTaskType = "readDirectory" | "processFile" | "downloadFile";

export class FtpTask extends BaseTask {
  constructor(type: FtpTaskType, payload: any) {
    super({
      type,
      payload,
    });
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

export class FtpTaskOutput extends BaseTaskOutput {
  // TODO: determine the structure of output
  output: any[];
  nextTasks?: FtpTask[];

  constructor() {
    super();
    this.output = [];
    this.nextTasks = [];
  }
}

export class FtpSource extends BaseSource {
  private client: Client;

  constructor(credentials: FtpAuthCredentials) {
    super(credentials);
    this.client = new Client();
  }

  public async initialize(): Promise<void> {
    await this.client.access({
      host: this.getCredential("host") as string,
      port: Number(this.getCredential("port") || "21") as number,
      user: this.getCredential("user") as string,
      password: this.getCredential("password") as string,
      secure: false,
    });
  }

  public async validateAuthentication(): Promise<boolean> {
    try {
      await this.initialize();
      await this.shutdown();

      // TODO: add logging
      return true;
    } catch (err) {
      // TODO: add logging
      return false;
    }
  }

  // NOTE: run a task
  // based on the type of task being run return different data
  // also return a set of other tasks to run
  // with FTP this would be the contents of a file
  // a list of files to get contents of
  // or a list of directories to get files from
  public async runTask(task: FtpTask): Promise<any> {
    if (this.client.closed) {
      await this.initialize();
    }

    // determine what type of task to run
    // if (task.type === 'readDirectory') {
    //   return this.processDir(task);
    // }

    // if (task.type === 'processFile') {
    //   return this.processFile(task);
    // }

    // if (task.type === 'downloadFile') {
    //   return this.downloadFile(task);
    // }

    const dirs = await this.client.list("/");
    return null;
  }

  public async processData(data: any): Promise<any[]> {
    console.log(data);
    // TODO: implement processData
    return [];
  }

  public async getNextTask(
    currentTask: FtpTask | null,
  ): Promise<FtpTask | null> {
    console.log(currentTask);
    // TODO: implement getNextTask
    return null;
  }

  public async shutdown(): Promise<void> {
    this.client.close();
  }
}
