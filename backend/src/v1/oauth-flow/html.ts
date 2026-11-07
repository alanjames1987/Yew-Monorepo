// Tiny escaping helper - client_name/client_id come from DCR registration,
// which is unauthenticated (see plan doc's "no rate limiting yet"
// decision), so anything from a client is attacker-influenceable and must
// be escaped before landing in the plain HTML consent/login pages.
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
