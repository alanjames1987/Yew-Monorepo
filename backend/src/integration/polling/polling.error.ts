export const ERROR_CODES = {
  INTEGRATION_NOT_FOUND: 'polling.integrationNotFound',
  INTEGRATION_LOAD_FAILED: 'polling.integrationLoadFailed',
  TASK_EXECUTION_FAILED: 'polling.taskExecutionFailed',
  OUTPUT_SAVE_FAILED: 'polling.outputSaveFailed',
  INVALID_TASK_TYPE: 'polling.invalidTaskType',
  UNKNOWN_INTEGRATION_DOMAIN: 'polling.unknownIntegrationDomain',
} as const;

export class IntegrationNotFoundError extends Error {
  constructor(public domain: string) {
    super(`Integration plugin not found for domain: ${domain}`);
    this.name = ERROR_CODES.INTEGRATION_NOT_FOUND;
  }
}

export class UnknownIntegrationDomainError extends Error {
  constructor(public domain: string) {
    super(`Unknown integration domain: ${domain}`);
    this.name = ERROR_CODES.UNKNOWN_INTEGRATION_DOMAIN;
  }
}

export class IntegrationLoadFailedError extends Error {
  constructor(
    public domain: string,
    public originalError: Error,
  ) {
    super(
      `Failed to load integration plugin ${domain}: ${originalError.message}`,
    );
    this.name = ERROR_CODES.INTEGRATION_LOAD_FAILED;
  }
}

export class TaskExecutionFailedError extends Error {
  constructor(
    public taskType: string,
    public integrationId: string,
    public originalError: Error,
  ) {
    super(
      `Task ${taskType} failed for user-integration ${integrationId}: ${originalError.message}`,
    );
    this.name = ERROR_CODES.TASK_EXECUTION_FAILED;
  }
}

export class OutputSaveFailedError extends Error {
  constructor(
    public integrationId: string,
    public originalError: Error,
  ) {
    super(
      `Failed to save outputs for user-integration ${integrationId}: ${originalError.message}`,
    );
    this.name = ERROR_CODES.OUTPUT_SAVE_FAILED;
  }
}
