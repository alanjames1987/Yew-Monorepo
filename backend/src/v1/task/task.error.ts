export class TaskNotFoundError extends Error {
  constructor(public id: string) {
    super(`Task with id '${id}' not found`);
    this.name = 'task.notFound';
  }
}
