import * as fs from 'fs';
import * as path from 'path';

import { Injectable } from '@nestjs/common';

import { FilterQuery} from 'mongoose';

// service values
@Injectable()
export class IntegrationService {
  constructor(
  ) {}

  async readMany(values: any) {
    const query: FilterQuery<any> = values.dto.filterQuery;

    // query.userId = values.user._id;

    // read from the integration folder
    const files = fs.readdirSync(path.join(__dirname, '../../integration'));

    // ignore _base folder
    files.splice(0, 1);

    // for each integration directory read the manifest.json file

    const manifests: any[] = [];

    files.forEach((file) => {
      const manifest = JSON.parse(
        fs.readFileSync(path.join(__dirname, '../../integration', file, 'manifest.json'), 'utf8'),
      );
      manifests.push(manifest);
    });

    return {
      total: manifests.length,
      results: manifests,
    };

    // const total = await this.userIntegrationGmailModel.countDocuments(
    //   values.dto.filterQuery,
    // );

    // const results = await this.userIntegrationGmailModel
    //   .find(values.dto.filterQuery)
    //   .sort(values.dto.sortQuery)
    //   .skip(values.dto.skip)
    //   .limit(values.dto.limit);

    // return {
    //   total: total,
    //   results: results,
    // };
  }

  async readOne(values: any) {
    const query: FilterQuery<any> = { _id: values._id };

    query.userId = values.user._id;

    // const record = await this.userIntegrationGmailModel.findOne(query);

    // TODO: throw error if record is not found

    return {} as any;
  }
}
