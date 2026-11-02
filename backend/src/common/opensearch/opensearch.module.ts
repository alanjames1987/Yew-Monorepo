import { Module, Global, Injectable } from '@nestjs/common';
import { Client } from '@opensearch-project/opensearch';

import {
  OPENSEARCH_HOST,
  OPENSEARCH_PORT,
  OPENSEARCH_USERNAME,
  OPENSEARCH_PASSWORD,
} from '../config/secrets';

@Injectable()
class OpenSearchService {
  private readonly client: Client;

  constructor() {
    const host = OPENSEARCH_HOST || 'localhost';
    const port = OPENSEARCH_PORT || '9200';
    // Port 443 conventionally means TLS - lets a remote, Traefik-fronted
    // OpenSearch (e.g. the homelab's, reached over the internet by the
    // AWS-hosted backend) work via https without a separate config field.
    // Internal same-network callers keep using plain http on 9200 as before.
    const protocol = port === '443' ? 'https' : 'http';

    this.client = new Client({
      node: `${protocol}://${host}:${port}`,
      ...(OPENSEARCH_USERNAME && OPENSEARCH_PASSWORD
        ? {
            auth: {
              username: OPENSEARCH_USERNAME,
              password: OPENSEARCH_PASSWORD,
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
    OpenSearchService,
    {
      provide: 'OPENSEARCH_CLIENT',
      useFactory: (openSearchService: OpenSearchService) => {
        return openSearchService.getClient();
      },
      inject: [OpenSearchService],
    },
  ],
  exports: ['OPENSEARCH_CLIENT'],
})
export class OpenSearchModule {}
