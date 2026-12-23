import manifest from '../manifest.json';

import {
  BaseContent,
  BaseIntegration,
  BaseTask,
  BaseTaskOutput,
  BaseTaskResult,
  ContentExistenceChecker,
  contentStateMetadata,
  ContentStateReader,
  CredentialRefresher,
  IntegrationCredentials,
  IntegrationLogger,
  KnownExternalIdsReader,
  stringValue,
} from '../../_base/main';
import { ApiClient, ApiError, normalizeBaseUrl } from '../../_base/http';
import type {
  IntegrationExport,
  IntegrationManifest,
} from '../../../common/integration-loader/integration-loader.service';
import { MAX_FILE_TEXT_LENGTH } from '../../../common/file-text/extract-file-text';
import { nextcloudNotesPasswordLogs } from './nextcloud-notes-password.log';

const ID_PREFIX = 'nextcloud-notes:';
const NOTES_API = '/index.php/apps/notes/api/v1';
const NOTES_PER_TASK = 25;

export type NextcloudNotesTaskType = 'start' | 'readNotes';

export class NextcloudNotesTask extends BaseTask<{ ids?: number[] }> {
  type: NextcloudNotesTaskType;

  constructor(type: NextcloudNotesTaskType, payload: { ids?: number[] } = {}) {
    super({ type, payload });
    this.type = type;
  }
}

export class NextcloudNotesTaskResult extends BaseTaskResult {
  output: BaseTaskOutput[];
  tasks: NextcloudNotesTask[];

  constructor(config: Partial<NextcloudNotesTaskResult> = {}) {
    super();
    this.output = config.output || [];
    this.tasks = config.tasks || [];
  }
}

export interface NextcloudNote {
  id: number;
  etag: string;
  title: string;
  category: string;
  // Seconds since 1970
  modified: number;
  favorite: boolean;
  content?: string;
}

export class NextcloudNotesIntegration extends BaseIntegration {
  private client: ApiClient;
  private serverUrl: string;

  constructor(
    credentials: IntegrationCredentials,
    contentExists?: ContentExistenceChecker,
    credentialService?: CredentialRefresher,
    userIntegrationId?: string,
    logger?: IntegrationLogger,
    contentStateReader?: ContentStateReader,
    integrationManifest?: Partial<IntegrationManifest>,
    knownExternalIdsReader?: KnownExternalIdsReader,
  ) {
    super(
      credentials,
      contentExists,
      credentialService,
      userIntegrationId,
      logger,
      contentStateReader,
      integrationManifest,
      knownExternalIdsReader,
    );
    this.serverUrl = normalizeBaseUrl(stringValue(credentials.serverUrl) ?? '');
    const login = Buffer.from(
      `${stringValue(credentials.username) ?? ''}:${stringValue(credentials.appPassword) ?? ''}`,
    ).toString('base64');
    this.client = new ApiClient('Nextcloud', this.serverUrl, {
      Authorization: `Basic ${login}`,
      Accept: 'application/json',
      // Without it, Nextcloud asks a wrong password to sign in with a browser
      'OCS-APIRequest': 'true',
    });
  }

  public async validateAuthentication(): Promise<boolean> {
    try {
      await this.listNotes();
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger?.errorWithContext(
        nextcloudNotesPasswordLogs.authenticationValidationFailed.replace({
          error: message,
        }),
        error instanceof Error ? error.stack || '' : message,
        this.logContext('validateAuthentication'),
      );
      return false;
    }
  }

  public async runTask(
    task: NextcloudNotesTask,
  ): Promise<NextcloudNotesTaskResult> {
    this.logger?.logWithContext(
      nextcloudNotesPasswordLogs.taskReceived.replace({ taskType: task.type }),
      this.logContext('runTask'),
    );
    if (task.type === 'start') {
      return this.compareNotes();
    }
    if (task.type === 'readNotes') {
      return this.readNotes(task.payload.ids ?? []);
    }
    this.logger?.warnWithContext(
      nextcloudNotesPasswordLogs.taskTypeUnknown.replace({
        taskType: task.type,
      }),
      this.logContext('runTask'),
    );
    return new NextcloudNotesTaskResult();
  }

  public toContent(note: NextcloudNote): BaseContent {
    const text = note.content ?? '';
    return {
      title: note.title || 'Untitled note',
      body: text.slice(0, MAX_FILE_TEXT_LENGTH),
      source: `${this.serverUrl}/index.php/apps/notes/note/${note.id}`,
      metadata: {
        noteId: note.id,
        etag: note.etag,
        category: note.category,
        favorite: note.favorite,
        modifiedDate: new Date(note.modified * 1000).toISOString(),
        textTruncated: text.length > MAX_FILE_TEXT_LENGTH,
      },
      identities: [],
    };
  }

  /** Lists every note without its text, and reads only the changed ones. */
  private async compareNotes(): Promise<NextcloudNotesTaskResult> {
    const notes = await this.listNotes();
    const savedStates = await this.getContentState(
      notes.map(({ id }) => {
        return externalId(id);
      }),
    );
    const changedIds = notes
      .filter((note) => {
        const saved = savedStates.get(externalId(note.id));
        return (
          !saved ||
          this.forceRefetch ||
          contentStateMetadata(saved).etag !== note.etag
        );
      })
      .map(({ id }) => {
        return id;
      });

    const goneIds = await this.getKnownExternalIds(ID_PREFIX);
    notes.forEach(({ id }) => {
      goneIds.delete(externalId(id));
    });

    this.logger?.logWithContext(
      nextcloudNotesPasswordLogs.notesCompared.replace({
        noteCount: notes.length,
        changedCount: changedIds.length,
        deletedCount: goneIds.size,
      }),
      this.logContext('compareNotes'),
    );
    const tasks: NextcloudNotesTask[] = [];
    for (let start = 0; start < changedIds.length; start += NOTES_PER_TASK) {
      tasks.push(
        new NextcloudNotesTask('readNotes', {
          ids: changedIds.slice(start, start + NOTES_PER_TASK),
        }),
      );
    }
    return new NextcloudNotesTaskResult({
      output: [...goneIds].map((id) => {
        return new BaseTaskOutput({ code: 200, id, deleted: true });
      }),
      tasks,
    });
  }

  private async readNotes(ids: number[]): Promise<NextcloudNotesTaskResult> {
    const output: BaseTaskOutput[] = [];
    for (const id of ids) {
      const note = await this.readNote(id);
      if (!note) {
        output.push(
          new BaseTaskOutput({ code: 200, id: externalId(id), deleted: true }),
        );
        continue;
      }
      const content = this.toContent(note);
      output.push(
        new BaseTaskOutput({
          code: 200,
          id: externalId(id),
          timestamp: new Date(note.modified * 1000),
          content,
          searchableText: this.toSearchableText(content),
        }),
      );
    }
    return new NextcloudNotesTaskResult({ output });
  }

  private async listNotes(): Promise<NextcloudNote[]> {
    try {
      return await this.client.getJson<NextcloudNote[]>(`${NOTES_API}/notes`, {
        exclude: 'content',
      });
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        throw new Error(
          "Nextcloud answered 404: the Notes app isn't installed, or the server address is wrong",
        );
      }
      throw error;
    }
  }

  /** Null when it was deleted since it was listed. */
  private async readNote(id: number): Promise<NextcloudNote | null> {
    try {
      return await this.client.getJson<NextcloudNote>(
        `${NOTES_API}/notes/${id}`,
      );
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        return null;
      }
      throw error;
    }
  }

  private logContext(method: string) {
    return {
      module: NextcloudNotesIntegration.name,
      method,
      userIntegrationId: this.userIntegrationId,
    };
  }
}

function externalId(noteId: number): string {
  return `${ID_PREFIX}${noteId}`;
}

export const integration: IntegrationExport = () => {
  return {
    // JSON imports widen string literals (authType, display)
    manifest: manifest as IntegrationManifest,
    Integration: NextcloudNotesIntegration,
  };
};
