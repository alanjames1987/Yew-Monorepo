import {
  Injectable,
  LoggerService,
  LogLevel,
  Inject,
  Optional,
} from '@nestjs/common';
import { Logger as NestLogger } from '@nestjs/common';

import { LogBase } from './create-logs.helper';
import {
  LOGGING_ENABLED,
  LOKI_URL,
  SERVICE_NAME,
  NODE_ENV,
  HOSTNAME,
} from '../config/secrets';
import { ContextService } from '../context/context.service';

export interface LogContext {
  module: string;
  requestId?: string;
  userId?: string;
  method?: string;
  [key: string]: any;
}

@Injectable()
export class CustomLoggerService extends NestLogger implements LoggerService {
  private lokiUrl: string;
  private serviceName: string;
  private environment: string;

  constructor(@Optional() private readonly contextService?: ContextService) {
    super('Application');

    // Load configuration from secrets
    this.lokiUrl = LOKI_URL || '';
    this.serviceName = SERVICE_NAME || 'canknowpy-backend';
    this.environment = NODE_ENV || 'development';
  }

  /**
   * Log a message with context
   * @param message - The log message (string or LogBase object)
   * @param context - Additional context (module, requestId, userId, etc.)
   */
  logWithContext(message: string | LogBase, context: LogContext) {
    context = this.withAmbientContext(context);
    if (!LOGGING_ENABLED) {
      return;
    }

    const { formattedMessage, logCode } = this.extractMessage(message);
    const logEntry = this.formatLogEntry(
      'log',
      formattedMessage,
      context,
      undefined,
      logCode,
    );
    const consoleMessage = this.formatMessageWithContext(
      formattedMessage,
      context,
    );
    super.log(consoleMessage, context.module);
    this.sendToLoki(logEntry);
  }

  /**
   * Log an error with context
   * @param message - The error message (string or LogBase object)
   * @param trace - The error stack trace
   * @param context - Additional context (module, requestId, userId, etc.)
   */
  errorWithContext(
    message: string | LogBase,
    trace: string,
    context: LogContext,
  ) {
    context = this.withAmbientContext(context);
    if (!LOGGING_ENABLED) {
      return;
    }

    const { formattedMessage, logCode } = this.extractMessage(message);
    const logEntry = this.formatLogEntry(
      'error',
      formattedMessage,
      context,
      trace,
      logCode,
    );
    const consoleMessage = this.formatMessageWithContext(
      formattedMessage,
      context,
    );
    super.error(consoleMessage, trace, context.module);
    this.sendToLoki(logEntry);
  }

  /**
   * Log a warning with context
   * @param message - The warning message (string or LogBase object)
   * @param context - Additional context (module, requestId, userId, etc.)
   */
  warnWithContext(message: string | LogBase, context: LogContext) {
    context = this.withAmbientContext(context);
    if (!LOGGING_ENABLED) {
      return;
    }

    const { formattedMessage, logCode } = this.extractMessage(message);
    const logEntry = this.formatLogEntry(
      'warn',
      formattedMessage,
      context,
      undefined,
      logCode,
    );
    const consoleMessage = this.formatMessageWithContext(
      formattedMessage,
      context,
    );
    super.warn(consoleMessage, context.module);
    this.sendToLoki(logEntry);
  }

  /**
   * Log a debug message with context
   * @param message - The debug message (string or LogBase object)
   * @param context - Additional context (module, requestId, userId, etc.)
   */
  debugWithContext(message: string | LogBase, context: LogContext) {
    context = this.withAmbientContext(context);
    if (!LOGGING_ENABLED) {
      return;
    }

    const { formattedMessage, logCode } = this.extractMessage(message);
    const logEntry = this.formatLogEntry(
      'debug',
      formattedMessage,
      context,
      undefined,
      logCode,
    );
    const consoleMessage = this.formatMessageWithContext(
      formattedMessage,
      context,
    );
    super.debug(consoleMessage, context.module);
    this.sendToLoki(logEntry);
  }

  /**
   * Push a one-shot startup "service.version" log to Loki so the running
   * version of every service is visible in one place (filter
   * event="service.version"). A dedicated push rather than logWithContext()
   * so it carries its own event label, matched by the other services'
   * standalone pushes. Trello card 3D7Vh00s.
   */
  logServiceVersion(version: string) {
    super.log(`service.version - version: ${version}`, 'Startup');

    if (!this.lokiUrl) {
      return;
    }

    try {
      const url = new URL(this.lokiUrl);
      const username = url.username;
      const password = url.password;
      url.username = '';
      url.password = '';

      const lokiPushUrl = new URL('/loki/api/v1/push', url.toString());

      const headers: HeadersInit = { 'Content-Type': 'application/json' };
      if (username && password) {
        headers['Authorization'] = `Basic ${Buffer.from(
          `${username}:${password}`,
        ).toString('base64')}`;
      }

      const payload = {
        streams: [
          {
            stream: {
              service: this.serviceName,
              environment: this.environment,
              event: 'service.version',
              level: 'info',
            },
            values: [[`${Date.now()}000000`, JSON.stringify({ version })]],
          },
        ],
      };

      fetch(lokiPushUrl.toString(), {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      }).catch((error) => {
        console.error('Failed to send version to Loki:', error.message);
      });
    } catch (error) {
      console.error('Error sending version to Loki:', error);
    }
  }

  /**
   * Format message with context for console output
   * Appends all context fields (except module) as key-value pairs to the message
   * @param message - The log message
   * @param context - The context object
   * @returns Formatted message with context appended
   */
  /**
   * Adds the ambient logging context (requestId, userId, jobId of the
   * current request or background job - see ContextService) to every log
   * line, so lines from code that never asks for it (integration plugins)
   * can still be tied to the job that caused them. Explicit fields win.
   */
  private withAmbientContext(context: LogContext): LogContext {
    const ambient = ContextService.currentLoggingContext();
    const merged: Record<string, any> = { ...context };
    for (const [key, value] of Object.entries(ambient)) {
      if (value !== undefined && merged[key] === undefined) {
        merged[key] = value;
      }
    }
    return merged as LogContext;
  }

  private formatMessageWithContext(
    message: string,
    context: LogContext,
  ): string {
    // Extract context fields, excluding 'module' since it's shown separately
    const contextEntries = Object.entries(context)
      .filter(([key]) => key !== 'module')
      .map(([key, value]) => {
        // Format the value appropriately
        if (value === null || value === undefined) {
          return `${key}: ${value}`;
        }
        if (typeof value === 'object') {
          return `${key}: ${JSON.stringify(value)}`;
        }
        return `${key}: ${value}`;
      });

    // If there are context entries, append them to the message
    if (contextEntries.length > 0) {
      return `${message} - ${contextEntries.join(', ')}`;
    }

    return message;
  }

  /**
   * Extracts formatted message and log code from a string or LogBase object
   * @param message - String or LogBase object
   * @returns Object with formattedMessage and optional logCode
   */
  private extractMessage(message: string | LogBase): {
    formattedMessage: string;
    logCode?: string;
  } {
    if (typeof message === 'string') {
      return { formattedMessage: message };
    }
    return {
      formattedMessage: `${message.code}: ${message.message}`,
      logCode: message.code,
    };
  }

  /**
   * Format log entry with all context
   * Automatically enriches with traceId and spanId from ContextService if available
   */
  private formatLogEntry(
    level: string,
    message: string,
    context: LogContext,
    trace?: string,
    logCode?: string,
  ) {
    // Get trace correlation IDs from AsyncLocalStorage if not provided in context
    const asyncContext = this.contextService?.getLoggingContext();

    return {
      timestamp: new Date().toISOString(),
      level,
      message,
      logCode,
      service: this.serviceName,
      environment: this.environment,
      module: context.module,
      requestId: context.requestId ?? asyncContext?.requestId,
      userId: context.userId ?? asyncContext?.userId,
      traceId: asyncContext?.traceId, // Automatically from ContextService
      spanId: asyncContext?.spanId, // Automatically from ContextService
      method: context.method,
      trace,
      ...context,
    };
  }

  /**
   * Send log to Loki
   */
  private sendToLoki(logEntry: any) {
    if (!this.lokiUrl) {
      return;
    }

    try {
      const url = new URL(this.lokiUrl);
      const username = url.username;
      const password = url.password;

      // Remove credentials from the URL for the fetch call
      url.username = '';
      url.password = '';

      const lokiPushUrl = new URL('/loki/api/v1/push', url.toString());

      const headers: HeadersInit = {
        'Content-Type': 'application/json',
      };

      if (username && password) {
        const credentials = Buffer.from(`${username}:${password}`).toString(
          'base64',
        );
        headers['Authorization'] = `Basic ${credentials}`;
      }

      const payload = {
        streams: [
          {
            stream: {
              service: this.serviceName,
              environment: this.environment,
              module: logEntry.module,
              level: logEntry.level,
            },
            values: [
              [
                `${Date.now()}000000`, // Loki expects nanosecond timestamps
                JSON.stringify(logEntry),
              ],
            ],
          },
        ],
      };

      // Send to Loki asynchronously (fire and forget)
      fetch(lokiPushUrl.toString(), {
        method: 'POST',
        headers: headers,
        body: JSON.stringify(payload),
      }).catch((error) => {
        // Silently fail if Loki is unavailable
        console.error('Failed to send log to Loki:', error.message);
      });
    } catch (error) {
      // Don't let logging errors break the application
      console.error('Error sending to Loki:', error);
    }
  }
}
