import { SalesforceIntegration } from '../src/main';
import { IssueTrackerTask } from '../../_base/issue-tracker';

// An org answering like Salesforce's REST API reference. Syncing itself is
// tested in _base/issue-tracker.spec.ts.

const SITE = 'https://acme.my.salesforce.com';
const API = '/services/data/v62.0';

describe('SalesforceIntegration', () => {
  let queries: string[];

  beforeEach(() => {
    queries = [];
    jest.spyOn(global, 'fetch').mockImplementation(async (input) => {
      const url = new URL(String(input));
      expect(url.origin).toBe(SITE);
      const path = url.pathname.replace(API, '');
      if (path === '/sobjects') {
        return Response.json({
          sobjects: [
            { name: 'Account', queryable: true },
            { name: 'Case', queryable: true },
            { name: 'Lead', queryable: false },
            { name: 'Widget__c', queryable: true },
          ],
        });
      }
      if (path === '/sobjects/Case/describe') {
        return Response.json({
          fields: [
            { name: 'Id', label: 'Case ID', type: 'id' },
            { name: 'CaseNumber', label: 'Case Number', type: 'string' },
            { name: 'Subject', label: 'Subject', type: 'string' },
            { name: 'Status', label: 'Status', type: 'picklist' },
            { name: 'Description', label: 'Description', type: 'textarea' },
            { name: 'Priority', label: 'Priority', type: 'picklist' },
            { name: 'AccountId', label: 'Account ID', type: 'reference' },
            { name: 'Product__c', label: 'Product', type: 'string' },
          ],
        });
      }
      if (path === '/query' || path.startsWith('/query/')) {
        const q = url.searchParams.get('q') ?? path;
        queries.push(q);
        if (q.includes('FROM CaseComment')) {
          return Response.json({
            done: false,
            nextRecordsUrl: `${API}/query/01gCOMMENTS-2000`,
            records: [
              {
                CommentBody: 'Sent a replacement',
                CreatedBy: { Name: 'Bob', Email: 'bob@acme.com' },
              },
              { CommentBody: null, CreatedBy: { Name: 'Bob' } },
            ],
          });
        }
        if (q.includes('01gCOMMENTS')) {
          return Response.json({
            done: true,
            records: [{ CommentBody: 'Arrived', CreatedBy: { Name: 'Ada' } }],
          });
        }
        return Response.json({
          done: false,
          nextRecordsUrl: `${API}/query/01gD0000002HU6KIAW-2000`,
          records: [
            {
              Id: '500D000000AbCdE',
              CaseNumber: '00001026',
              Subject: 'Broken hinge',
              Status: 'Working',
              Description: 'The lid came off',
              Priority: 'High',
              Product__c: null,
              CreatedDate: '2026-12-01T10:00:00.000+0000',
              SystemModstamp: '2026-12-20T10:00:00.000+0000',
              Owner: { Name: 'Support queue' },
              CreatedBy: { Name: 'Ada L', Email: 'ada@acme.com' },
            },
          ],
        });
      }
      return Response.json([{ errorCode: 'NOT_FOUND' }], { status: 404 });
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const salesforce = () => {
    return new SalesforceIntegration({
      accessToken: 'token',
      refreshToken: 'refresh',
      __integrationConfig: {
        siteUrl: 'acme.my.salesforce.com/',
        clientId: 'key',
        clientSecret: 'secret',
      },
    });
  };

  it('lists the kinds of records the user can read', async () => {
    const result = await salesforce().runTask(new IssueTrackerTask('start'));

    expect(
      result.tasks.map((task) => {
        return task.payload.project;
      }),
    ).toEqual(['Account', 'Case']);
  });

  it('indexes records with their text fields and case comments', async () => {
    const result = await salesforce().runTask(
      new IssueTrackerTask('listIssues', {
        project: 'Case',
        page: 1,
        startedAt: '2026-12-21T00:00:00.000Z',
        since: '2026-12-20T00:00:00.000Z',
      }),
    );

    expect(queries[0]).toBe(
      'SELECT Id, CreatedDate, SystemModstamp, Subject, CaseNumber, Status, Description, Priority, Product__c, Owner.Name, CreatedBy.Name, CreatedBy.Email FROM Case WHERE SystemModstamp > 2026-12-20T00:00:00Z ORDER BY SystemModstamp ASC',
    );
    expect(queries[1]).toContain("WHERE ParentId = '500D000000AbCdE'");
    expect(result.output[0]).toMatchObject({
      id: 'salesforce:Case#500D000000AbCdE',
      content: {
        title: 'Broken hinge',
        source: `${SITE}/lightning/r/Case/500D000000AbCdE/view`,
        metadata: { state: 'Working' },
      },
    });
    expect(result.output[0].content.body).toContain(
      'The lid came off\nPriority: High',
    );
    expect(result.output[0].content.body).toContain('Bob: Sent a replacement');
    expect(result.output[0].content.body).toContain('Ada: Arrived');
    expect(result.output[0].searchableText).toContain('Case 00001026');
    expect(result.tasks[0].payload).toMatchObject({
      page: 2,
      pageToken: `${API}/query/01gD0000002HU6KIAW-2000`,
    });
  });
});
