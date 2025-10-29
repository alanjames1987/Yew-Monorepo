import { Injectable, LoggerService, LogLevel } from '@nestjs/common';
import { Logger as NestLogger } from '@nestjs/common';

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

    // Load configuration from environment variables
    this.lokiUrl = process.env.LOKI_URL || '';
    this.datadogApiKey = process.env.DATADOG_API_KEY || '';
    this.datadogSite = process.env.DATADOG_SITE || 'datadoghq.com';
    this.serviceName = process.env.SERVICE_NAME || 'yew-backend';
    this.environment = process.env.NODE_ENV || 'development';
  }

  /**
   * Log a message with context
   * @param message - The log message
   * @param context - Additional context (module, requestId, userId, etc.)
   */
  logWithContext(message: string, context: LogContext) {
    const logEntry = this.formatLogEntry('log', message, context);
    super.log(message, context.module);
    this.sendToLoki(logEntry);
    this.sendToDatadog(logEntry);
  }

  /**
   * Log an error with context
   * @param message - The error message
   * @param trace - The error stack trace
   * @param context - Additional context (module, requestId, userId, etc.)
   */
  errorWithContext(message: string, trace: string, context: LogContext) {
    const logEntry = this.formatLogEntry('error', message, context, trace);
    super.error(message, trace, context.module);
    this.sendToLoki(logEntry);
    this.sendToDatadog(logEntry);
  }

  /**
   * Log a warning with context
   * @param message - The warning message
   * @param context - Additional context (module, requestId, userId, etc.)
   */
  warnWithContext(message: string, context: LogContext) {
    const logEntry = this.formatLogEntry('warn', message, context);
    super.warn(message, context.module);
    this.sendToLoki(logEntry);
    this.sendToDatadog(logEntry);
  }

  /**
   * Log a debug message with context
   * @param message - The debug message
   * @param context - Additional context (module, requestId, userId, etc.)
   */
  debugWithContext(message: string, context: LogContext) {
    const logEntry = this.formatLogEntry('debug', message, context);
    super.debug(message, context.module);
    this.sendToLoki(logEntry);
    this.sendToDatadog(logEntry);
  }

  /**
   * Format log entry with all context
   */
  private formatLogEntry(
    level: string,
    message: string,
    context: LogContext,
    trace?: string,
  ) {
    return {
      timestamp: new Date().toISOString(),
      level,
      message,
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
      fetch(`${this.lokiUrl}/loki/api/v1/push`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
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
        hostname: process.env.HOSTNAME || 'unknown',
        message: logEntry.message,
        level: logEntry.level,
        service: this.serviceName,
        ...logEntry,
      };

      // Send to Datadog asynchronously (fire and forget)
      fetch(
        `https://http-intake.logs.${this.datadogSite}/api/v2/logs`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'DD-API-KEY': this.datadogApiKey,
          },
          body: JSON.stringify(payload),
        },
      ).catch((error) => {
        // Silently fail if Datadog is unavailable
        console.error('Failed to send log to Datadog:', error.message);
      });
    } catch (error) {
      // Don't let logging errors break the application
      console.error('Error sending to Datadog:', error);
    }
  }
}
