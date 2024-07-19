import { uuidv7 } from 'uuidv7';

export enum TaskPayloadIntegrationEnums {
  GmailGetIds = 'gmail.getIds',
  GmailGetMessages = 'gmail.getMessages',
  // GoogleCalendar = 'google_calendar',
  // SFTP = 'sftp',
  // RSync = 'rsync',
}

export class TaskPayloadData {
  public userId: string;
  public integration: any;
}

export class TaskPayload extends TaskPayloadData {
  public id: string;

  constructor(value: TaskPayloadData) {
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

export class TaskPayloadGmailGetIds extends TaskPayload {
  public integration: TaskPayloadIntegrationEnums.GmailGetIds = TaskPayloadIntegrationEnums.GmailGetIds;

  public page: string;

  constructor(value: any) {
    super(value);
  }
}

export class TaskPayloadGmailGetMessages extends TaskPayload {
  public integration: TaskPayloadIntegrationEnums.GmailGetMessages = TaskPayloadIntegrationEnums.GmailGetMessages;

  public messageId: string;

  constructor(value: any) {
    super(value);
  }
}