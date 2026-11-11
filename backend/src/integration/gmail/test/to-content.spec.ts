import {
  GmailIntegration,
  GmailAuthCredentials,
  GmailRawEmail,
} from '../src/main';

describe('GmailIntegration#toContent identities', () => {
  const integration = new GmailIntegration(
    new GmailAuthCredentials({
      clientId: 'test-client-id',
      clientSecret: 'test-client-secret',
      accessToken: 'test-access-token',
      refreshToken: 'test-refresh-token',
    }),
  );

  const baseRaw: GmailRawEmail = {
    id: 'msg-1',
    subject: 'Test subject',
    from: '',
    to: '',
    cc: '',
    body: '<p>Body</p>',
    threadId: 'thread-1',
    labelIds: [],
    hasAttachments: false,
    attachmentCount: 0,
  };

  it('adds a lowercased display-name identity alongside the email for a quoted sender', () => {
    const content = integration.toContent({
      ...baseRaw,
      from: '"Scott Axel" <scott.axel@example.com>',
    });

    expect(content.identities).toEqual([
      { value: 'scott.axel@example.com', role: 'sender' },
      { value: 'scott axel', role: 'sender' },
    ]);
  });

  it('only adds the email identity when there is no display name', () => {
    const content = integration.toContent({
      ...baseRaw,
      from: 'bare@example.com',
    });

    expect(content.identities).toEqual([
      { value: 'bare@example.com', role: 'sender' },
    ]);
  });

  it('keeps commas inside a quoted display name from splitting the address list', () => {
    const content = integration.toContent({
      ...baseRaw,
      to: '"Smith, John" <john@example.com>, other@example.com',
    });

    expect(content.identities).toEqual([
      { value: 'john@example.com', role: 'recipient' },
      { value: 'smith, john', role: 'recipient' },
      { value: 'other@example.com', role: 'recipient' },
    ]);
  });
});
