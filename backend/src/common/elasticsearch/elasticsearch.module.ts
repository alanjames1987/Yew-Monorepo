import { Module, Global, Injectable } from '@nestjs/common';
import { Client } from '@elastic/elasticsearch';

import {
  ELASTICSEARCH_HOST,
  ELASTICSEARCH_PORT,
  ELASTICSEARCH_USERNAME,
  ELASTICSEARCH_PASSWORD,
} from '../config/secrets';

@Injectable()
class ElasticsearchService {
  private readonly client: Client;

  constructor() {
    const host = ELASTICSEARCH_HOST || 'localhost';
    const port = ELASTICSEARCH_PORT || '9200';
    // Port 443 conventionally means TLS - lets a remote, Traefik-fronted
    // Elasticsearch (e.g. the homelab's, reached over the internet by the
    // AWS-hosted backend) work via https without a separate config field.
    // Internal same-network callers keep using plain http on 9200 as before.
    const protocol = port === '443' ? 'https' : 'http';

    this.client = new Client({
      node: `${protocol}://${host}:${port}`,
      ...(ELASTICSEARCH_USERNAME && ELASTICSEARCH_PASSWORD
        ? {
            auth: {
              username: ELASTICSEARCH_USERNAME,
              password: ELASTICSEARCH_PASSWORD,
            },
          }
        : {}),
    });
  }

  getClient(): Client {
    return this.client;
  }
}

@Global()
@Module({
  providers: [
    ElasticsearchService,
    {
      provide: 'ELASTICSEARCH_CLIENT',
      useFactory: (elasticsearchService: ElasticsearchService) => {
        return elasticsearchService.getClient();
      },
      inject: [ElasticsearchService],
    },
  ],
  exports: ['ELASTICSEARCH_CLIENT'],
})
export class ElasticsearchModule {}
