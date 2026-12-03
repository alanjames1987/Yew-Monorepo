// Metadata keys written by HasGrantResource / HasGrantAction and read by
// GrantGuard. In their own file so the decorator and guard don't import each
// other.
export const GRANT_RESOURCE_KEY = 'grant:resource';
export const GRANT_EXCLUDE_KEY = 'grant:exclude';
export const GRANT_ACTION_KEY = 'grant:action';
export const GRANT_PUBLIC_KEY = 'grant:public';
