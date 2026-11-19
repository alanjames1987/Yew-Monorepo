/**
 * Which stored credential values a user-integration response may expose
 * (m63qIzLZ). Fail closed: a value is returned only when the integration's
 * manifest declares it as a controlFlow field AND the field is neither
 * `type: "password"` nor marked `"redacted": true`. Everything else -
 * undeclared keys (e.g. OAuth access/refresh tokens the Gmail/Google
 * Calendar flows write into credentials), internal keys, and secrets - is
 * never returned. A forgotten flag can only hide a value, never leak one.
 *
 * Redacted fields are left out of `credentials` entirely and listed by name
 * in `redacted` (only when they hold a value), so the UI can mark them
 * ("saved - leave blank to keep") without seeing the secret. No placeholder
 * value: nothing in `credentials` is ever anything but a real stored value,
 * and a key that isn't sent back on PATCH simply means "unchanged".
 * Field rules are documented in backend/src/integration/_base/LANGUAGE.md.
 */

export interface CredentialVisibility {
  // Declared, non-redacted credential values keyed by field name.
  credentials: Record<string, any>;
  // Names of redacted fields that currently hold a value.
  redacted: string[];
}

// Display-only field types that never correspond to a stored value.
const NON_VALUE_FIELD_TYPES = new Set(['link']);

export function isRedactedField(field: Record<string, any>): boolean {
  return field.type === 'password' || field.redacted === true;
}

function hasValue(value: unknown): boolean {
  return value !== undefined && value !== null && value !== '';
}

export function getCredentialVisibility(
  controlFlow: unknown,
  credentials: Record<string, any> | null | undefined,
): CredentialVisibility {
  const visible: Record<string, any> = {};
  const redacted: string[] = [];

  if (!Array.isArray(controlFlow) || !credentials) {
    return { credentials: visible, redacted };
  }

  for (const field of controlFlow) {
    if (!field || typeof field !== 'object') continue;
    const name = (field as Record<string, any>).name;
    if (typeof name !== 'string' || name === '') continue;
    if (NON_VALUE_FIELD_TYPES.has((field as Record<string, any>).type)) {
      continue;
    }
    if (!Object.prototype.hasOwnProperty.call(credentials, name)) continue;

    const value = credentials[name];
    if (isRedactedField(field as Record<string, any>)) {
      if (hasValue(value)) redacted.push(name);
      continue;
    }
    visible[name] = value;
  }

  return { credentials: visible, redacted };
}
