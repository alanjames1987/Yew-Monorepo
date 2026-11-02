import { Inject } from '@nestjs/common';
import { Command, CommandRunner } from 'nest-commander';
import { Client } from '@opensearch-project/opensearch';

@Command({
  name: 'opensearch:ping',
  description: 'Check connectivity to the OpenSearch cluster',
})
export class OpenSearchPingCommand extends CommandRunner {
  constructor(@Inject('OPENSEARCH_CLIENT') private readonly client: Client) {
    super();
  }

  async run(): Promise<void> {
    try {
      const alive = await this.client.ping();
      const health = await this.client.cluster.health();

      console.log('✓ OpenSearch is reachable');
      console.log(`  Ping: ${alive}`);
      console.log(`  Cluster: ${health.body.cluster_name}`);
      console.log(`  Status: ${health.body.status}`);
      console.log(`  Nodes: ${health.body.number_of_nodes}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`✗ Failed to reach OpenSearch: ${message}`);
      process.exit(1);
    }
  }
}
