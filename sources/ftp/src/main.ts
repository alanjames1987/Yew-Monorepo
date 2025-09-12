import { Client } from "basic-ftp";

import { BaseSource, BaseAuthCredentials, BaseTask } from "../../_base/main";

export class FtpTask extends BaseTask {
  constructor(type: string, payload: any) {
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

export class FtpSource extends BaseSource {
  private client: Client;

  constructor(credentials: FtpAuthCredentials) {
    super(credentials);
    this.client = new Client();
  }

  async initialize(): Promise<void> {
    await this.client.access({
      host: this.getCredential("host") as string,
      port: Number(this.getCredential("port") || "21") as number,
      user: this.getCredential("user") as string,
      password: this.getCredential("password") as string,
      secure: false,
    });
  }

  async validateAuthentication(): Promise<boolean> {
    try {
      await this.initialize();
      this.client.close();

      // TODO: add logging
      return true;
    } catch (err) {
      // TODO: add logging
      return false;
    }
  }

  async fetchData(task: FtpTask): Promise<any> {
    console.log(task);
    // TODO: implement fetchData
    return null;
  }

  async processData(data: any): Promise<any[]> {
    console.log(data);
    // TODO: implement processData
    return [];
  }

  async getNextTask(currentTask: FtpTask | null): Promise<FtpTask | null> {
    console.log(currentTask);
    // TODO: implement getNextTask
    return null;
  }

  async shutdown(): Promise<void> {
    this.client.close();
  }
}
