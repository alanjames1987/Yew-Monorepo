// Thrown when a PATCH sets a default to a config id the user doesn't own
// (or that doesn't exist). The FK only guarantees existence, not ownership,
// so the service checks ownership against the owning config service before
// saving and raises this when that check fails. `kind` is the config type
// ('embedding' | 'rag' | 'agent' | 'rerank' | 'citation').
export class UserSettingConfigNotFoundError extends Error {
  constructor(
    public kind: string,
    public id: string,
  ) {
    super(`${kind} config with id '${id}' not found`);
    this.name = 'userSetting.configNotFound';
  }
}

// Someone whose settings the caller can't reach, or who doesn't exist
export class UserSettingUserNotFoundError extends Error {
  constructor(public userId: string) {
    super(`User with id '${userId}' not found`);
    this.name = 'userSetting.userNotFound';
  }
}
