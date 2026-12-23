import { Client } from '@opensearch-project/opensearch';

import { OpenSearchMigrationInterface } from './opensearch-migration.interface';
import { OPENSEARCH_INDEX } from '../../common/config/secrets';

// Search documents follow the Postgres migration of the same name: the
// Nextcloud Calendar and Notes integrations now end in -password. Runs on
// every boot like every OpenSearch migration; once renamed, nothing matches
// the old names, so it changes nothing again. Vector chunks carry no
// integrationDomain, so only the content and content-chunk indexes change.
const ALIASES = [
  `${OPENSEARCH_INDEX || 'user_integration_content'}_alias`,
  `${OPENSEARCH_INDEX || 'user_integration_content'}_chunks_alias`,
];

const RENAMES: Record<string, string> = {
  'nextcloud-calendar': 'nextcloud-calendar-password',
  'nextcloud-notes': 'nextcloud-notes-password',
};

async function rename(
  client: Client,
  renames: Record<string, string>,
): Promise<void> {
  for (const alias of ALIASES) {
    const { body: exists } = await client.indices.existsAlias({
      name: alias,
    });
    if (!exists) {
      continue;
    }
    await client.updateByQuery({
      index: alias,
      conflicts: 'proceed',
      refresh: true,
      body: {
        query: { terms: { integrationDomain: Object.keys(renames) } },
        script: {
          lang: 'painless',
          source:
            'ctx._source.integrationDomain = params.renames[ctx._source.integrationDomain]',
          params: { renames },
        },
      },
    });
  }
}

export default {
  name: '1795200000000-nextcloud-password-domains',

  async up(client: Client): Promise<void> {
    await rename(client, RENAMES);
  },

  async down(client: Client): Promise<void> {
    await rename(
      client,
      Object.fromEntries(
        Object.entries(RENAMES).map(([from, to]) => [to, from]),
      ),
    );
  },
} satisfies OpenSearchMigrationInterface;
