import { SelectQueryBuilder } from 'typeorm';

export interface BaseReadManyInput {
    inIds?: string[];
    ninIds?: string[];
    skip?: number;
    limit?: number;
    sortKey?: string;
    sortValue?: string;
    createdAtFrom?: Date;
    createdAtTo?: Date;
    updatedAtFrom?: Date;
    updatedAtTo?: Date;
}

export function applyBaseReadManyFilters<T>(
  qb: SelectQueryBuilder<T>,
  filters: BaseReadManyInput
): SelectQueryBuilder<T> {
  const alias = qb.alias;

    if (filters.inIds?.length) {
    qb.andWhere(`${alias}.id IN (:...inIds)`, { inIds: filters.inIds });
  }

  if (filters.ninIds?.length) {
    qb.andWhere(`${alias}.id NOT IN (:...ninIds)`, { ninIds: filters.ninIds });
  }

  if (filters.createdAtFrom) {
    qb.andWhere(`${alias}.created_at >= :createdAtFrom`, {
      createdAtFrom: filters.createdAtFrom,
    });
  }

  if (filters.createdAtTo) {
    qb.andWhere(`${alias}.created_at <= :createdAtTo`, {
      createdAtTo: filters.createdAtTo,
    });
  }

  if (filters.updatedAtFrom) {
    qb.andWhere(`${alias}.updated_at >= :updatedAtFrom`, {
      updatedAtFrom: filters.updatedAtFrom,
    });
  }

  if (filters.updatedAtTo) {
    qb.andWhere(`${alias}.updated_at <= :updatedAtTo`, {
      updatedAtTo: filters.updatedAtTo,
    });
  }

  return qb;
}
