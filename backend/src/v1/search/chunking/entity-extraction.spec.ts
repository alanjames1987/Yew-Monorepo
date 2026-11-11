import { extractEntities, lastPathSegment } from './entity-extraction';

describe('lastPathSegment', () => {
  it('returns null for an empty source', () => {
    expect(lastPathSegment('')).toBeNull();
  });

  it('returns null only when there is truly no segment at all', () => {
    expect(lastPathSegment('/')).toBeNull();
  });

  it('treats the bare domain as the segment for a path-less URL', () => {
    // No scheme/host awareness, deliberately - naive slash-splitting means
    // a root URL's "segment" is just its domain, which is still a
    // reasonable, searchable token for a site's landing page.
    expect(lastPathSegment('https://example.com')).toBe('example.com');
    expect(lastPathSegment('https://example.com/')).toBe('example.com');
  });

  it('extracts the last segment of a URL path', () => {
    expect(
      lastPathSegment('https://example.com/products/wireless-headphones'),
    ).toBe('wireless-headphones');
  });

  it('strips a query string and fragment before taking the segment', () => {
    expect(
      lastPathSegment('https://example.com/docs/page?utm_source=foo#section'),
    ).toBe('page');
  });

  it('extracts the basename of a file path', () => {
    expect(
      lastPathSegment(
        '/mnt/shared/2024/finance/reports/report-Q3-2024-final.pdf',
      ),
    ).toBe('report-Q3-2024-final.pdf');
  });

  it('decodes percent-escapes for readability', () => {
    expect(lastPathSegment('https://example.com/files/My%20Report.pdf')).toBe(
      'My Report.pdf',
    );
  });

  it('falls back to the raw segment on a malformed escape', () => {
    expect(lastPathSegment('https://example.com/files/100%off')).toBe(
      '100%off',
    );
  });
});

describe('extractEntities', () => {
  it('returns nothing for empty text', () => {
    expect(extractEntities('')).toEqual([]);
  });

  it('returns nothing for plain prose with no entities', () => {
    const text =
      'We discussed the quarterly roadmap and agreed to follow up next week.';
    expect(extractEntities(text)).toEqual([]);
  });

  describe('email', () => {
    it('extracts a plain email address', () => {
      const text = 'Please contact scott.axel@example.com for details.';
      const entities = extractEntities(text);
      expect(entities).toEqual([
        { type: 'email', value: 'scott.axel@example.com', start: 15, end: 37 },
      ]);
    });

    it('extracts multiple email addresses', () => {
      const text = 'cc: alice@foo.com, bob@bar.org';
      const entities = extractEntities(text).filter((e) => e.type === 'email');
      expect(entities.map((e) => e.value)).toEqual([
        'alice@foo.com',
        'bob@bar.org',
      ]);
    });

    it('does not treat the domain inside an email as a URL', () => {
      const text = 'scott.axel@example.com';
      const entities = extractEntities(text);
      expect(entities).toEqual([
        { type: 'email', value: 'scott.axel@example.com', start: 0, end: 22 },
      ]);
    });
  });

  describe('phone', () => {
    it('extracts a parenthesized US phone number', () => {
      const text = 'Call us at (555) 123-4567 anytime.';
      const entities = extractEntities(text).filter((e) => e.type === 'phone');
      expect(entities).toHaveLength(1);
      expect(entities[0].value).toBe('(555) 123-4567');
    });

    it('extracts a dash-separated phone number', () => {
      const entities = extractEntities('555-123-4567').filter(
        (e) => e.type === 'phone',
      );
      expect(entities[0].value).toBe('555-123-4567');
    });

    it('extracts a dot-separated phone number', () => {
      const entities = extractEntities('555.123.4567').filter(
        (e) => e.type === 'phone',
      );
      expect(entities[0].value).toBe('555.123.4567');
    });

    it('extracts a +1-prefixed phone number', () => {
      const entities = extractEntities('+1 555 123 4567').filter(
        (e) => e.type === 'phone',
      );
      expect(entities[0].value).toBe('+1 555 123 4567');
    });

    it('extracts a bare 10-digit phone number', () => {
      const entities = extractEntities('5551234567').filter(
        (e) => e.type === 'phone',
      );
      expect(entities[0].value).toBe('5551234567');
    });
  });

  describe('url', () => {
    it('extracts an https URL and strips trailing sentence punctuation', () => {
      const text = 'See https://example.com/docs/page for more info.';
      const entities = extractEntities(text).filter((e) => e.type === 'url');
      expect(entities[0].value).toBe('https://example.com/docs/page');
    });

    it('extracts a www.-prefixed URL', () => {
      const text = 'Visit www.example.com today.';
      const entities = extractEntities(text).filter((e) => e.type === 'url');
      expect(entities[0].value).toBe('www.example.com');
    });

    it('reports a start/end range matching the stripped value', () => {
      const text = 'Link: https://example.com/a).';
      const entities = extractEntities(text).filter((e) => e.type === 'url');
      const entity = entities[0];
      expect(text.slice(entity.start, entity.end)).toBe(entity.value);
    });
  });

  describe('address', () => {
    it('extracts a simple street address', () => {
      const text = 'Meet me at 123 Main Street tomorrow.';
      const entities = extractEntities(text).filter(
        (e) => e.type === 'address',
      );
      expect(entities[0].value).toBe('123 Main Street');
    });

    it('extracts an abbreviated street suffix', () => {
      const text = 'The office moved to 456 Oak Ave.';
      const entities = extractEntities(text).filter(
        (e) => e.type === 'address',
      );
      expect(entities[0].value.startsWith('456 Oak Ave')).toBe(true);
    });

    it('extracts an address with an apartment/unit designator', () => {
      const text = 'Ship to 789 Pine Road Apt 4B please.';
      const entities = extractEntities(text).filter(
        (e) => e.type === 'address',
      );
      expect(entities[0].value).toBe('789 Pine Road Apt 4B');
    });
  });

  it('extracts a mix of entity types from the same document with correct offsets', () => {
    const text =
      'Contact Jane at jane@example.com or (555) 123-4567, office at 123 Main Street, more info at https://example.com.';
    const entities = extractEntities(text);

    const byType = Object.fromEntries(entities.map((e) => [e.type, e]));
    expect(byType.email.value).toBe('jane@example.com');
    expect(byType.phone.value).toBe('(555) 123-4567');
    expect(byType.address.value).toBe('123 Main Street');
    expect(byType.url.value).toBe('https://example.com');

    for (const entity of entities) {
      expect(text.slice(entity.start, entity.end)).toBe(entity.value);
    }
  });
});
