/**
 * Base structure for a log with code and message
 */
export interface LogBase {
  code: string;
  message: string;
}

/**
 * Log Message Structure
 *
 * Represents a structured log with a unique code and human-readable message.
 * Includes a .replace() method for template variable substitution.
 */
export interface LogMessage extends LogBase {
  replace(vars: Record<string, unknown>): LogBase;
}

/**
 * Converts camelCase to SCREAMING_SNAKE_CASE for template variable matching
 * @example 'userId' -> 'USER_ID'
 */
function camelToSnakeUpper(str: string): string {
  return str
    .replace(/([A-Z])/g, '_$1')
    .toUpperCase()
    .replace(/^_/, '');
}

/**
 * Creates structured log objects with unique codes and messages.
 *
 * @param namespace - The namespace for the logs (typically the module name, e.g., 'userLogs')
 * @param messages - Object mapping log keys to human-readable messages
 * @returns Object mapping log keys to LogMessage objects with codes, messages, and replace method
 *
 * @example
 * ```typescript
 * export const userLogs = createLogs('userLogs', {
 *   userCreationStarting: 'User creation process initiated',
 *   userCreationComplete: 'User created successfully with id: $ID and email: $EMAIL',
 *   userNotFound: 'User not found for id: $ID',
 * });
 *
 * // Usage without variables:
 * logger.logWithContext(userLogs.userCreationStarting, context);
 *
 * // Usage with variables:
 * logger.logWithContext(
 *   userLogs.userCreationComplete.replace({ id: user.id, email: user.email }),
 *   context
 * );
 * // Results in: "User created successfully with id: 123 and email: user@example.com"
 * ```
 */
export function createLogs<T extends Record<string, string>>(
  namespace: string,
  messages: T,
): Record<keyof T, LogMessage> {
  return Object.entries(messages).reduce(
    (acc, [key, message]) => {
      const code = `${namespace}.${key}`;

      acc[key as keyof T] = {
        code,
        message,
        replace(vars: Record<string, unknown>): {
          code: string;
          message: string;
        } {
          let replacedMessage = message;

          for (const [varKey, varValue] of Object.entries(vars)) {
            const placeholder = `$${camelToSnakeUpper(varKey)}`;
            replacedMessage = replacedMessage.replace(
              placeholder,
              String(varValue),
            );
          }

          return {
            code,
            message: replacedMessage,
          };
        },
      };
      return acc;
    },
    {} as Record<keyof T, LogMessage>,
  );
}
