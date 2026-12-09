// The link someone opens to sign up from an invitation
export function inviteUrl(id: string): string {
  return `${window.location.origin}/#/invite/${id}`;
}
