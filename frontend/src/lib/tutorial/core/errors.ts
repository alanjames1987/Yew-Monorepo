export class TutorialNotFoundError extends Error {
  constructor(public readonly tutorialId: string) {
    super(`Tutorial "${tutorialId}" is not registered.`);
    this.name = 'TutorialNotFoundError';
  }
}
