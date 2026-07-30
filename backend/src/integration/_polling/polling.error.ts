/**
 * ============================================================================
 * OVERVIEW
 * ============================================================================
 *
 * This file defines the specific `Error` subclasses `PollingProcessor` and
 * `PollingService` throw (`IntegrationNotFoundError`,
 * `TaskExecutionFailedError`, `OutputSaveFailedError`, and others), so
 * calling code can `instanceof`-check exactly what went wrong instead of
 * matching on an error message. Each class wraps the real underlying error
 * as a field, so the original stack trace isn't lost, and sets `this.name`
 * to a stable string code from `ERROR_CODES` that's easy to search for in
 * the logs.
 *
 * ============================================================================
 * STEP BY STEP
 * ============================================================================
 *
 * 1. ERROR_CODES - a const object mapping each error's stable string code
 *    (e.g. 'polling.taskExecutionFailed'). Each error class sets
 *    `this.name` to its corresponding code in its constructor, which is what
 *    ends up in logs/error responses as a greppable identifier, separate
 *    from the human-readable message.
 *
 * 2. IntegrationNotFoundError(domain: string)
 *    Thrown by PollingProcessor.handleTask when
 *    integrationLoaderService.getInstance() returns undefined for a given
 *    integrationDomain.
 *
 * 3. UnknownIntegrationDomainError(domain: string)
 *    Declared here but not currently thrown anywhere in this directory -
 *    reserved for a domain that's structurally invalid rather than just
 *    "plugin not found".
 *
 * 4. IntegrationLoadFailedError(domain: string, originalError: Error)
 *    Declared here but not currently thrown within this directory itself;
 *    the code 'polling.integrationLoadFailed' matches a log message in
 *    polling.log.ts (integrationLoadFailed) reserved for the same failure
 *    mode at the loader level.
 *
 * 5. TaskExecutionFailedError(taskType: string, integrationId: string, originalError: Error)
 *    Thrown by PollingProcessor.handleTask's catch block as the final
 *    rethrow, once retry-scheduling and reauth-marking have both been ruled
 *    out/handled. This is what actually reaches Bull as a job failure and
 *    triggers the 'failed' event PollingProducer listens for.
 *
 * 6. OutputSaveFailedError(integrationId: string, originalError: Error)
 *    Thrown by PollingService.saveOutput's outer catch block, wrapping
 *    whatever error wasn't already handled by the per-output duplicate/index/
 *    embedding-specific handling inside the loop.
 */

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
