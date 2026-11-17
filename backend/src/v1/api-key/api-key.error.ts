export class ApiKeyNotFoundError extends Error {
  constructor(public id: string) {
    super(`API key with id '${id}' not found`);
    this.name = 'apiKey.notFound';
  }
}
