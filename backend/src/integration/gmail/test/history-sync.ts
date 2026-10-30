// Unit tests for Gmail's incremental sync (checkChanges/historyId) and the
// delete signals it produces. The Google API is never called - `googleapis`
// is replaced with jest.mock, same convention as
// google-calendar/test/test.ts. Runs in the backend suite via
// history-sync.spec.ts (the backend's jest only picks up *.spec.ts files).

const mockMessagesList = jest.fn();
const mockMessagesGet = jest.fn();
const mockHistoryList = jest.fn();
const mockGetProfile = jest.fn();
const mockSetCredentials = jest.fn();

jest.mock('googleapis', () => ({
  google: {
    auth: {
      OAuth2: jest.fn().mockImplementation(() => ({
        setCredentials: mockSetCredentials,
      })),
    },
    gmail: jest.fn().mockImplementation(() => ({
      users: {
        messages: { list: mockMessagesList, get: mockMessagesGet },
        history: { list: mockHistoryList },
        getProfile: mockGetProfile,
      },
    })),
  },
}));

jest.mock('../../../common/config/secrets', () => ({
  GOOGLE_CLIENT_ID: 'test-client-id',
  GOOGLE_CLIENT_SECRET: 'test-client-secret',
}));

import {
  GmailIntegration,
  GmailAuthCredentials,
  GmailTask,
  GmailTaskPayload,
  integration,
} from '../src/main';

const credentials = () =>
  new GmailAuthCredentials({
    clientId: 'test-client-id',
    clientSecret: 'test-client-secret',
    accessToken: 'test-access-token',
    refreshToken: 'test-refresh-token',
  });

// Same shape PollingProcessor builds: credentials plus __syncState
const makeGmail = (
  options: {
    syncState?: Record<string, any>;
    contentExists?: any;
  } = {},
) =>
  new GmailIntegration(
    {
      ...credentials(),
      __syncState: options.syncState || {},
    } as any,
    options.contentExists,
    undefined,
    undefined,
    undefined,
    undefined,
    integration().manifest,
  );

const startTask = () => new GmailTask('start', new GmailTaskPayload({}));

describe('Gmail incremental sync (checkChanges/historyId)', () => {
  beforeEach(() => {
    mockMessagesList.mockReset();
    mockMessagesGet.mockReset();
    mockHistoryList.mockReset();
    mockGetProfile.mockReset();
  });

  describe('routing', () => {
    it('routes a start task to a full sync when no historyId is stored', async () => {
      mockMessagesList.mockResolvedValue({ data: { messages: [] } });
      mockGetProfile.mockResolvedValue({ data: { historyId: 'h-1' } });

      const result = await makeGmail().runTask(startTask());

      expect(mockMessagesList).toHaveBeenCalled();
      expect(mockHistoryList).not.toHaveBeenCalled();
      expect(result.syncState).toEqual({ historyId: 'h-1' });
    });

    it('routes a start task to checkChanges when a historyId is already stored', async () => {
      mockHistoryList.mockResolvedValue({ data: { history: [] } });

      await makeGmail({ syncState: { historyId: 'h-1' } }).runTask(startTask());

      expect(mockHistoryList).toHaveBeenCalledWith(
        expect.objectContaining({ startHistoryId: 'h-1' }),
      );
      expect(mockMessagesList).not.toHaveBeenCalled();
    });
  });

  describe('full sync -> historyId capture', () => {
    it('captures the current historyId once the last page is fetched', async () => {
      mockMessagesList.mockResolvedValue({ data: { messages: [] } });
      mockGetProfile.mockResolvedValue({ data: { historyId: 'h-42' } });

      const result = await makeGmail().runTask(startTask());

      expect(mockGetProfile).toHaveBeenCalledWith({ userId: 'me' });
      expect(result.syncState).toEqual({ historyId: 'h-42' });
    });

    it('does not capture a historyId while another page is still queued', async () => {
      mockMessagesList.mockResolvedValue({
        data: { messages: [], nextPageToken: 'page-2' },
      });

      const result = await makeGmail().runTask(startTask());

      expect(mockGetProfile).not.toHaveBeenCalled();
      expect(result.syncState).toBeUndefined();
      expect(result.tasks).toHaveLength(1);
      expect(result.tasks![0].type).toBe('getEmailList');
    });
  });

  describe('checkChanges delete/resync signals', () => {
    it('emits a delete output for a hard-deleted message', async () => {
      mockHistoryList.mockResolvedValue({
        data: {
          history: [{ messagesDeleted: [{ message: { id: 'msg-1' } }] }],
          historyId: 'h-2',
        },
      });

      const result = await makeGmail({
        syncState: { historyId: 'h-1' },
      }).runTask(startTask());

      expect(result.output).toEqual([
        expect.objectContaining({ id: 'msg-1', deleted: true }),
      ]);
      expect(result.tasks).toEqual([]);
      expect(result.syncState).toEqual({ historyId: 'h-2' });
    });

    it('emits a delete output for a message labelled TRASH', async () => {
      mockHistoryList.mockResolvedValue({
        data: {
          history: [
            {
              labelsAdded: [{ message: { id: 'msg-1' }, labelIds: ['TRASH'] }],
            },
          ],
          historyId: 'h-2',
        },
      });

      const result = await makeGmail({
        syncState: { historyId: 'h-1' },
      }).runTask(startTask());

      expect(result.output).toEqual([
        expect.objectContaining({ id: 'msg-1', deleted: true }),
      ]);
      expect(result.tasks).toEqual([]);
    });

    it('emits a delete output for a message labelled SPAM', async () => {
      mockHistoryList.mockResolvedValue({
        data: {
          history: [
            { labelsAdded: [{ message: { id: 'msg-1' }, labelIds: ['SPAM'] }] },
          ],
          historyId: 'h-2',
        },
      });

      const result = await makeGmail({
        syncState: { historyId: 'h-1' },
      }).runTask(startTask());

      expect(result.output).toEqual([
        expect.objectContaining({ id: 'msg-1', deleted: true }),
      ]);
    });

    it('enqueues a downloadEmail task instead of a delete for an unrelated label change', async () => {
      mockHistoryList.mockResolvedValue({
        data: {
          history: [
            {
              labelsAdded: [
                { message: { id: 'msg-1' }, labelIds: ['STARRED'] },
              ],
            },
          ],
          historyId: 'h-2',
        },
      });

      const result = await makeGmail({
        syncState: { historyId: 'h-1' },
      }).runTask(startTask());

      expect(result.output).toEqual([]);
      expect(result.tasks).toEqual([
        expect.objectContaining({
          type: 'downloadEmail',
          payload: expect.objectContaining({ emailId: 'msg-1' }),
        }),
      ]);
    });

    it('enqueues a downloadEmail task for a brand-new message', async () => {
      mockHistoryList.mockResolvedValue({
        data: {
          history: [{ messagesAdded: [{ message: { id: 'msg-new' } }] }],
          historyId: 'h-2',
        },
      });

      const result = await makeGmail({
        syncState: { historyId: 'h-1' },
      }).runTask(startTask());

      expect(result.tasks).toEqual([
        expect.objectContaining({
          type: 'downloadEmail',
          payload: expect.objectContaining({ emailId: 'msg-new' }),
        }),
      ]);
    });

    it('does not re-download a message that was also deleted in the same page', async () => {
      mockHistoryList.mockResolvedValue({
        data: {
          history: [
            {
              labelsAdded: [{ message: { id: 'msg-1' }, labelIds: ['TRASH'] }],
              labelsRemoved: [
                { message: { id: 'msg-1' }, labelIds: ['UNREAD'] },
              ],
            },
          ],
          historyId: 'h-2',
        },
      });

      const result = await makeGmail({
        syncState: { historyId: 'h-1' },
      }).runTask(startTask());

      expect(result.output).toEqual([
        expect.objectContaining({ id: 'msg-1', deleted: true }),
      ]);
      expect(result.tasks).toEqual([]);
    });
  });

  describe('history expiry fallback', () => {
    it('clears the stored historyId and falls back to a full resync on a 404', async () => {
      const expiredError: any = new Error('Requested entity was not found.');
      expiredError.code = 404;
      mockHistoryList.mockRejectedValue(expiredError);

      const result = await makeGmail({
        syncState: { historyId: 'h-stale' },
      }).runTask(startTask());

      expect(result.syncState).toEqual({ historyId: null });
      expect(result.tasks).toEqual([
        expect.objectContaining({ type: 'getEmailList' }),
      ]);
      expect(result.output).toEqual([]);
    });
  });
});
