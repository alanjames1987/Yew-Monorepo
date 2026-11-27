import { createHash } from 'crypto';

import { DefaultNamingStrategy, NamingStrategyInterface } from 'typeorm';

// snake_case table/column naming for every Postgres DataSource.
//
// Ported from typeorm-naming-strategies 4.1.0 (MIT), which doesn't work
// with TypeORM 1.0: it imports snakeCase from a TypeORM-internal path and
// overrides interface methods 1.0 removed. Every existing table, column,
// join column and constraint name was generated through it, so the output
// here must stay byte-for-byte identical - naming-strategy.spec.ts checks
// that against the real entity metadata.

// Same regexes as TypeORM 0.3's internal StringUtils.snakeCase.
export function snakeCase(str: string): string {
  return (
    str
      // ABc -> a_bc
      .replace(/([A-Z])([A-Z])([a-z])/g, '$1_$2$3')
      // aC -> a_c
      .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
      .toLowerCase()
  );
}

export class SnakeNamingStrategy
  extends DefaultNamingStrategy
  implements NamingStrategyInterface
{
  // Hash behind every generated PK_/FK_/UQ_/IDX_ name. TypeORM 0.3 hashed
  // encodeURIComponent(key); 1.0 hashes the raw key, which renames any
  // constraint whose key has spaces or symbols - e.g. partial indexes,
  // whose WHERE clause is part of the key. Keep the 0.3 hash so the
  // entities keep matching the constraints the migrations created.
  hash(input: string): string {
    return createHash('sha1').update(encodeURIComponent(input)).digest('hex');
  }

  tableName(className: string, customName?: string): string {
    return customName ? customName : snakeCase(className);
  }

  columnName(
    propertyName: string,
    customName: string | undefined,
    embeddedPrefixes: string[],
  ): string {
    return (
      snakeCase(embeddedPrefixes.concat('').join('_')) +
      (customName ? customName : snakeCase(propertyName))
    );
  }

  relationName(propertyName: string): string {
    return snakeCase(propertyName);
  }

  joinColumnName(relationName: string, referencedColumnName: string): string {
    return snakeCase(relationName + '_' + referencedColumnName);
  }

  joinTableName(
    firstTableName: string,
    secondTableName: string,
    firstPropertyName: string,
    _secondPropertyName: string,
  ): string {
    return snakeCase(
      firstTableName +
        '_' +
        firstPropertyName.replace(/\./gi, '_') +
        '_' +
        secondTableName,
    );
  }

  joinTableColumnName(
    tableName: string,
    propertyName: string,
    columnName?: string,
  ): string {
    return snakeCase(
      tableName + '_' + (columnName ? columnName : propertyName),
    );
  }
}
