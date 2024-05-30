import { uuidv7 } from 'uuidv7';

export enum TaskPayloadIntegrationEnums {
  Gmail = 'gmail',
  GoogleCalendar = 'google_calendar',
  SFTP = 'sftp',
  RSync = 'rsync',
}

export class TaskPayloadOptions {
  public userId: string;
  public accessToken: string;
  public refreshToken: string;
  public integration: TaskPayloadIntegrationEnums;
  public responseURL: string;
}

export class TaskPayload extends TaskPayloadOptions {
  public id: string;

  constructor(value: TaskPayloadOptions) {
    super();
    this.id = uuidv7();
    Object.assign(this, value);
  }

  toBuffer(): Buffer {
    return Buffer.from(JSON.stringify(this));
  }

  static fromBuffer(buffer: Buffer): TaskPayload {
    return JSON.parse(buffer.toString());
  }
}
