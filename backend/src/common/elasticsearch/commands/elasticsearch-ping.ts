import { Inject } from '@nestjs/common';
import { Command, CommandRunner } from 'nest-commander';
import { Client } from '@elastic/elasticsearch';

@Command({
  name: 'elasticsearch:ping',
  description: 'Check connectivity to the Elasticsearch cluster',
})
export class ElasticsearchPingCommand extends CommandRunner {
  constructor(@Inject('ELASTICSEARCH_CLIENT') private readonly client: Client) {
    super();
  }

  async run(): Promise<void> {
    try {
      const alive = await this.client.ping();
      const health = await this.client.cluster.health();

      console.log('✓ Elasticsearch is reachable');
      console.log(`  Ping: ${alive}`);
      console.log(`  Cluster: ${health.cluster_name}`);
      console.log(`  Status: ${health.status}`);
      console.log(`  Nodes: ${health.number_of_nodes}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`✗ Failed to reach Elasticsearch: ${message}`);
      process.exit(1);
    }
  }
}
