/**
 * Log Message Structure
 *
 * Represents a structured log with a unique code and human-readable message.
 */
export interface LogMessage {
  code: string;
  message: string;
}

/**
 * Creates structured log objects with unique codes and messages.
 *
 * @param namespace - The namespace for the logs (typically the module name, e.g., 'userLogs')
 * @param messages - Object mapping log keys to human-readable messages
 * @returns Object mapping log keys to LogMessage objects with codes and messages
 *
 * @example
 * ```typescript
 * export const userLogs = createLogs('userLogs', {
 *   userCreationStarting: 'User creation process initiated',
 *   userCreationComplete: 'User successfully created in database',
 * });
 *
 * // Results in:
 * // {
 * //   userCreationStarting: {
 * //     code: 'userLogs.userCreationStarting',
 * //     message: 'User creation process initiated'
 * //   },
 * //   ...
 * // }
 * ```
 */
export function createLogs<T extends Record<string, string>>(
  namespace: string,
  messages: T,
): Record<keyof T, LogMessage> {
  return Object.entries(messages).reduce(
    (acc, [key, message]) => {
      acc[key as keyof T] = {
        code: `${namespace}.${key}`,
        message: message,
      };
      return acc;
    },
    {} as Record<keyof T, LogMessage>,
  );
}
