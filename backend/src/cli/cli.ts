import * as dotenv from 'dotenv';

dotenv.config();

import { CommandFactory } from 'nest-commander';
import { CliModule } from './cli.module';

async function bootstrap() {
  try {
    console.log('Starting CLI application...');
    console.log('Arguments:', process.argv);
    await CommandFactory.run(CliModule, ['log', 'error', 'warn', 'debug']);
    console.log('CLI application finished');
  } catch (error) {
    console.error('Bootstrap error:', error);
    process.exit(1);
  }
}

bootstrap().catch((error) => {
  console.error('Unhandled bootstrap error:', error);
  process.exit(1);
});
