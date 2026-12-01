import * as fs from 'fs';
import * as path from 'path';

import { DataSource, EntityMetadata } from 'typeorm';

import { SnakeNamingStrategy, snakeCase } from './snake-naming.strategy';

// Every table, column, key, index and constraint name the entities
// produce, checked against naming-snapshot.json. That file was generated
// with the typeorm-naming-strategies package on TypeORM 0.3 - the naming
// every migration and the live schema were built with - so any drift
// (the strategy port, a TypeORM upgrade changing its hashing, ...) fails
// here instead of as a missing-column error in production.
//
// It is a plain JSON file rather than a Jest snapshot on purpose: `jest -u`
// must not be able to silently accept a rename.

const SNAPSHOT_PATH = path.join(__dirname, 'naming-snapshot.json');

export function describeNames(metadatas: EntityMetadata[]) {
  const byTable: Record<string, unknown> = {};
  for (const m of [...metadatas].sort((a, b) =>
    a.tableName.localeCompare(b.tableName),
  )) {
    byTable[m.tableName] = {
      columns: Object.fromEntries(
        m.columns
          .map((c) => [c.propertyPath, c.databaseName])
          .sort(([a], [b]) => a.localeCompare(b)),
      ),
      primaryKey: m.primaryColumns.map((c) => c.databaseName),
      foreignKeys: m.foreignKeys
        .map((fk) => ({
          name: fk.name,
          columns: fk.columnNames,
          references: `${fk.referencedTablePath}(${fk.referencedColumnNames.join(',')})`,
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      indices: m.indices
        .map((i) => ({
          name: i.name,
          columns: i.columns.map((c) => c.databaseName),
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      uniques: m.uniques
        .map((u) => ({
          name: u.name,
          columns: u.columns.map((c) => c.databaseName),
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    };
  }
  return byTable;
}

async function buildMetadatas(): Promise<EntityMetadata[]> {
  // Metadata only - nothing connects to a database.
  const dataSource = new DataSource({
    type: 'postgres',
    entities: [path.join(__dirname, '../../**/*.entity{.ts,.js}')],
    namingStrategy: new SnakeNamingStrategy(),
  });
  await (
    dataSource as unknown as { buildMetadatas(): Promise<void> }
  ).buildMetadatas();
  return dataSource.entityMetadatas;
}

describe('SnakeNamingStrategy', () => {
  it('converts the same way TypeORM 0.3 StringUtils.snakeCase did', () => {
    expect(snakeCase('UserIntegrationContent')).toBe(
      'user_integration_content',
    );
    expect(snakeCase('userIntegrationId')).toBe('user_integration_id');
    expect(snakeCase('OAuthClient')).toBe('o_auth_client');
    expect(snakeCase('apiKeyID')).toBe('api_key_id');
    expect(snakeCase('ragOutput2Text')).toBe('rag_output2_text');
    expect(snakeCase('already_snake')).toBe('already_snake');
  });

  it('produces exactly the names the schema was built with', async () => {
    const metadatas = await buildMetadatas();
    expect(metadatas.length).toBe(27);

    const actual = describeNames(metadatas);
    const expected = JSON.parse(fs.readFileSync(SNAPSHOT_PATH, 'utf-8'));
    expect(actual).toEqual(expected);
  });
});
