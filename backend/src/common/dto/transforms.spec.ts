import { transformValueToDate } from './transforms';

describe('transformValueToDate', () => {
  it('parses an ISO 8601 string', () => {
    expect(transformValueToDate('2026-01-01T00:00:00.000Z').toISOString()).toBe(
      '2026-01-01T00:00:00.000Z',
    );
  });

  it('parses a date-only string', () => {
    expect(transformValueToDate('2026-01-01').toISOString()).toBe(
      '2026-01-01T00:00:00.000Z',
    );
  });

  it('treats a digits-only string as epoch milliseconds', () => {
    expect(transformValueToDate('1767225600000').toISOString()).toBe(
      '2026-01-01T00:00:00.000Z',
    );
  });

  it('passes numbers and Dates through', () => {
    const date = new Date('2026-01-01T00:00:00.000Z');
    expect(transformValueToDate(date)).toBe(date);
    expect(transformValueToDate(date.getTime()).toISOString()).toBe(
      date.toISOString(),
    );
  });

  it('returns undefined for null/undefined', () => {
    expect(transformValueToDate(null)).toBeUndefined();
    expect(transformValueToDate(undefined)).toBeUndefined();
  });

  it('throws on an unparseable string', () => {
    expect(() => transformValueToDate('not a date')).toThrow(
      'Invalid date value',
    );
  });
});
