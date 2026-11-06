export class TutorialStatusNotFoundError extends Error {
  constructor(public id: string) {
    super(`Tutorial status with id '${id}' not found`);
    this.name = 'tutorialStatus.notFound';
  }
}

export class TutorialStatusNotFoundByTutorialNameError extends Error {
  constructor(
    public userId: string,
    public tutorialName: string,
  ) {
    super(
      `Tutorial status for tutorial '${tutorialName}' not found for this user`,
    );
    this.name = 'tutorialStatus.notFoundByTutorialName';
  }
}

export class TutorialStatusAlreadyExistsError extends Error {
  constructor(public tutorialName: string) {
    super(`Tutorial status for tutorial '${tutorialName}' already exists`);
    this.name = 'tutorialStatus.alreadyExists';
  }
}
