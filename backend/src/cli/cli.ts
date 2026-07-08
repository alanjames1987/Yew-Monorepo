import * as dotenv from 'dotenv';

dotenv.config();

// Disable observability for CLI commands
process.env.LOGGING_ENABLED = 'false';
process.env.TRACING_ENABLED = 'false';
process.env.METRICS_ENABLED = 'false';

import { CommandFactory } from 'nest-commander';
import { CliModule } from './cli.module';

async function bootstrap() {
  try {
    // Suppress routine NestJS startup chatter (InstanceLoader, RoutesResolver,
    // etc.) but keep error/warn visible. Passing `false` here instead hides
    // errors too - when module bootstrap fails, Nest's own exceptions-zone
    // teardown calls process.exit(1) directly (before our catch below ever
    // runs), and with logging fully disabled that exit is completely silent:
    // no stack trace, no message, nothing. Cost an hour to debug once
    // (missing BullModule registration in CliModule) - keep ['error', 'warn']
    // so the next bootstrap failure prints something.
    await CommandFactory.run(CliModule, ['error', 'warn']);
  } catch (error) {
    console.error('Bootstrap error:', error);
    process.exit(1);
  }
}

bootstrap().catch((error) => {
  console.error('Unhandled bootstrap error:', error);
  process.exit(1);
});
