// CLI entry point, invoked via `ts-node -r tsconfig-paths/register` (see
// package.json's migration-es:* scripts) - same invocation mechanism the
// existing `cli`/`cli:prod` scripts already use, kept deliberately
// separate from that nest-commander-based CLI (src/cli/cli.ts) since
// migrations need to run standalone, before the app's module graph
// exists, the same reason typeorm.config.ts doesn't go through Nest DI.
import * as dotenv from 'dotenv';

dotenv.config();

import { existsSync, writeFileSync } from 'fs';
import { join } from 'path';

import {
  opensearchMigrationClient,
  OPENSEARCH_MIGRATIONS_DIR,
} from '../../config/opensearch-migration.config';
import {
  runPendingOpenSearchMigrations,
  revertLastOpenSearchMigration,
  showOpenSearchMigrationStatus,
} from './run-opensearch-migrations';

function migrationTemplate(name: string): string {
  return `import { Client } from '@opensearch-project/opensearch';

import { OpenSearchMigrationInterface } from './opensearch-migration.interface';

export default {
  name: '${name}',

  async up(client: Client): Promise<void> {
    // TODO
  },

  async down(client: Client): Promise<void> {
    // TODO
  },
} satisfies OpenSearchMigrationInterface;
`;
}

async function main(): Promise<void> {
  const [command, arg] = process.argv.slice(2);

  switch (command) {
    case 'run': {
      const applied = await runPendingOpenSearchMigrations(
        opensearchMigrationClient,
      );
      console.log(
        applied.length > 0
          ? `Applied ${applied.length} migration(s): ${applied.join(', ')}`
          : 'No pending migrations.',
      );
      break;
    }

    case 'revert': {
      const reverted = await revertLastOpenSearchMigration(
        opensearchMigrationClient,
      );
      console.log(
        reverted ? `Reverted: ${reverted}` : 'No applied migrations to revert.',
      );
      break;
    }

    case 'show': {
      const status = await showOpenSearchMigrationStatus(
        opensearchMigrationClient,
      );
      status.forEach(({ name, applied }) =>
        console.log(`[${applied ? 'X' : ' '}] ${name}`),
      );
      break;
    }

    case 'create': {
      if (!arg) {
        throw new Error('Usage: migration-opensearch:create <name>');
      }

      const timestamp = Date.now();
      const kebabName = arg.replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase();
      const migrationName = `${timestamp}-${kebabName}`;
      const filePath = join(OPENSEARCH_MIGRATIONS_DIR, `${migrationName}.ts`);

      if (existsSync(filePath)) {
        throw new Error(`${filePath} already exists`);
      }

      writeFileSync(filePath, migrationTemplate(migrationName));
      console.log(`Created ${filePath}`);
      break;
    }

    default:
      throw new Error(
        `Unknown command "${command}". Usage: migration-opensearch:{run|revert|show|create <name>}`,
      );
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
