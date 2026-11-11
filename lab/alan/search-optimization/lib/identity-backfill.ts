/**
 * Re-derives `content.identities` from data ALREADY stored in
 * `content.metadata` - deliberately duplicated from
 * backend/src/integration/gmail/src/main.ts and
 * backend/src/integration/google-calendar/src/main.ts rather than
 * imported, since this lab project doesn't otherwise depend on backend/src
 * (see lib/env.ts et al - everything talks to Postgres/OpenSearch
 * directly). Keep this in sync with those two files' toContent() if either
 * changes - this is a backfill for content that already exists, not a
 * second implementation integrations are expected to call.
 */

export type IdentityRole = 'sender' | 'recipient' | 'organizer' | 'participant';

export interface Identity {
  value: string;
  role: IdentityRole;
}

/** Mirrors GmailIntegration#parseAddressList (backend/src/integration/gmail/src/main.ts). */
function parseAddressListWithName(headerValue: string | undefined): { email: string; name: string | null }[] {
  if (!headerValue) return [];

  const parts: string[] = [];
  let current = '';
  let inQuotes = false;
  for (const char of headerValue) {
    if (char === '"') {
      inQuotes = !inQuotes;
      current += char;
    } else if (char === ',' && !inQuotes) {
      parts.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  if (current.trim()) parts.push(current);

  return parts
    .map((part) => {
      const angleMatch = part.match(/<([^>]+)>/);
      const email = (angleMatch ? angleMatch[1] : part).trim().toLowerCase();
      const namePart = angleMatch ? part.slice(0, angleMatch.index).trim() : '';
      const name = namePart.replace(/^"|"$/g, '').trim().toLowerCase() || null;
      return { email, name };
    })
    .filter((addr) => addr.email);
}

/** Mirrors GmailIntegration#toContent's identities construction. */
export function gmailIdentitiesFromMetadata(metadata: { from?: string; to?: string; cc?: string }): Identity[] {
  const addressToIdentities = (addr: { email: string; name: string | null }, role: IdentityRole): Identity[] => [
    { value: addr.email, role },
    ...(addr.name ? [{ value: addr.name, role }] : []),
  ];

  return [
    ...parseAddressListWithName(metadata.from).flatMap((addr) => addressToIdentities(addr, 'sender')),
    ...parseAddressListWithName(metadata.to).flatMap((addr) => addressToIdentities(addr, 'recipient')),
    ...parseAddressListWithName(metadata.cc).flatMap((addr) => addressToIdentities(addr, 'recipient')),
  ];
}

interface CalendarPerson {
  email?: string | null;
  displayName?: string | null;
  organizer?: boolean;
}

/** Mirrors GoogleCalendarIntegration#toContent's identities construction. */
export function calendarIdentitiesFromMetadata(metadata: {
  organizer?: CalendarPerson | null;
  attendees?: CalendarPerson[];
}): Identity[] {
  return [
    ...(metadata.organizer?.email
      ? [
          { value: metadata.organizer.email.toLowerCase(), role: 'organizer' as const },
          ...(metadata.organizer.displayName
            ? [{ value: metadata.organizer.displayName.toLowerCase(), role: 'organizer' as const }]
            : []),
        ]
      : []),
    ...(metadata.attendees || [])
      .filter((attendee) => attendee.email && !attendee.organizer)
      .flatMap((attendee) => [
        { value: attendee.email!.toLowerCase(), role: 'participant' as const },
        ...(attendee.displayName
          ? [{ value: attendee.displayName.toLowerCase(), role: 'participant' as const }]
          : []),
      ]),
  ];
}
