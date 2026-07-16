import { Module, Global, Injectable } from '@nestjs/common';
import { Client } from '@elastic/elasticsearch';

import { ELASTICSEARCH_HOST, ELASTICSEARCH_PORT } from '../config/secrets';

@Injectable()
class ElasticsearchService {
  private readonly client: Client;

  constructor() {
    const host = ELASTICSEARCH_HOST || 'localhost';
    const port = ELASTICSEARCH_PORT || '9200';

    this.client = new Client({
      node: `http://${host}:${port}`,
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
