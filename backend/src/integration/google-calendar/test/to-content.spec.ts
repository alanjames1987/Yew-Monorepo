import {
  GoogleCalendarIntegration,
  GoogleCalendarAuthCredentials,
  GoogleCalendarRawEvent,
} from '../src/main';

describe('GoogleCalendarIntegration#toContent identities', () => {
  const integration = new GoogleCalendarIntegration(
    new GoogleCalendarAuthCredentials({
      clientId: 'test-client-id',
      clientSecret: 'test-client-secret',
      accessToken: 'test-access-token',
      refreshToken: 'test-refresh-token',
    }),
  );

  function rawEvent(
    overrides: Partial<GoogleCalendarRawEvent['event']>,
  ): GoogleCalendarRawEvent {
    return {
      event: {
        summary: 'Test event',
        start: { dateTime: '2026-01-01T10:00:00Z' },
        end: { dateTime: '2026-01-01T11:00:00Z' },
        ...overrides,
      },
      calendarTimeZone: 'UTC',
    };
  }

  it('adds a lowercased display-name identity alongside the organizer email', () => {
    const content = integration.toContent(
      rawEvent({
        organizer: {
          email: 'scott.axel@example.com',
          displayName: 'Scott Axel',
        },
      }),
    );

    expect(content.identities).toEqual([
      { value: 'scott.axel@example.com', role: 'organizer' },
      { value: 'scott axel', role: 'organizer' },
    ]);
  });

  it('only adds the organizer email identity when there is no display name', () => {
    const content = integration.toContent(
      rawEvent({ organizer: { email: 'bare@example.com' } }),
    );

    expect(content.identities).toEqual([
      { value: 'bare@example.com', role: 'organizer' },
    ]);
  });

  it('adds a display-name identity for each attendee that has one', () => {
    const content = integration.toContent(
      rawEvent({
        attendees: [
          { email: 'a@example.com', displayName: 'Attendee A' },
          { email: 'b@example.com' },
        ],
      }),
    );

    expect(content.identities).toEqual([
      { value: 'a@example.com', role: 'participant' },
      { value: 'attendee a', role: 'participant' },
      { value: 'b@example.com', role: 'participant' },
    ]);
  });
});
