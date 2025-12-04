import { Injectable, LoggerService, LogLevel } from '@nestjs/common';
import { Logger as NestLogger } from '@nestjs/common';

import { LogBase } from './create-logs.helper';
import {
  LOGGING_ENABLED,
  LOKI_URL,
  DATADOG_API_KEY,
  DATADOG_SITE,
  SERVICE_NAME,
  NODE_ENV,
  HOSTNAME,
} from '../config/secrets';

export interface LogContext {
  module: string;
  requestId?: string;
  userId?: string;
  method?: string;
  [key: string]: any;
}

export interface LogService {
  requestId?: string;
  traceId?: string;
  spanId?: string;
}

@Injectable()
export class CustomLoggerService extends NestLogger implements LoggerService {
  private lokiUrl: string;
  private datadogApiKey: string;
  private datadogSite: string;
  private serviceName: string;
  private environment: string;

  constructor() {
    super('Application');

    // Load configuration from secrets
    this.lokiUrl = LOKI_URL || '';
    this.datadogApiKey = DATADOG_API_KEY || '';
    this.datadogSite = DATADOG_SITE || 'datadoghq.com';
    this.serviceName = SERVICE_NAME || 'yew-backend';
    this.environment = NODE_ENV || 'development';
  }

  /**
   * Log a message with context
   * @param message - The log message (string or LogBase object)
   * @param context - Additional context (module, requestId, userId, etc.)
   */
  logWithContext(message: string | LogBase, context: LogContext) {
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
    super.log(formattedMessage, context.module);
    this.sendToLoki(logEntry);
    this.sendToDatadog(logEntry);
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
    super.error(formattedMessage, trace, context.module);
    this.sendToLoki(logEntry);
    this.sendToDatadog(logEntry);
  }

  /**
   * Log a warning with context
   * @param message - The warning message (string or LogBase object)
   * @param context - Additional context (module, requestId, userId, etc.)
   */
  warnWithContext(message: string | LogBase, context: LogContext) {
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
    super.warn(formattedMessage, context.module);
    this.sendToLoki(logEntry);
    this.sendToDatadog(logEntry);
  }

  /**
   * Log a debug message with context
   * @param message - The debug message (string or LogBase object)
   * @param context - Additional context (module, requestId, userId, etc.)
   */
  debugWithContext(message: string | LogBase, context: LogContext) {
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
    super.debug(formattedMessage, context.module);
    this.sendToLoki(logEntry);
    this.sendToDatadog(logEntry);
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
   */
  private formatLogEntry(
    level: string,
    message: string,
    context: LogContext,
    trace?: string,
    logCode?: string,
  ) {
    return {
      timestamp: new Date().toISOString(),
      level,
      message,
      logCode,
      service: this.serviceName,
      environment: this.environment,
      module: context.module,
      requestId: context.requestId,
      userId: context.userId,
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

  /**
   * Send log to Datadog
   */
  private sendToDatadog(logEntry: any) {
    if (!this.datadogApiKey) {
      return;
    }

    try {
      const payload = {
        ddsource: 'nodejs',
        ddtags: `env:${this.environment},service:${this.serviceName},module:${logEntry.module}`,
        hostname: HOSTNAME || 'unknown',
        message: logEntry.message,
        level: logEntry.level,
        service: this.serviceName,
        ...logEntry,
      };

      // Send to Datadog asynchronously (fire and forget)
      fetch(`https://http-intake.logs.${this.datadogSite}/api/v2/logs`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'DD-API-KEY': this.datadogApiKey,
        },
        body: JSON.stringify(payload),
      }).catch((error) => {
        // Silently fail if Datadog is unavailable
        console.error('Failed to send log to Datadog:', error.message);
      });
    } catch (error) {
      // Don't let logging errors break the application
      console.error('Error sending to Datadog:', error);
    }
  }
}
