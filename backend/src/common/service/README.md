# Shared Service Input

`input.ts` holds the shared list-query input for services. `BaseReadManyInput` is the common set of `readMany` filters (`inIds`, `ninIds`, `skip`, `limit`, `sortKey`, `sortValue` and the `createdAt`/`updatedAt` from-to ranges), and `applyBaseReadManyFilters` applies the ID and date-range filters to a TypeORM `SelectQueryBuilder`. Paging and sorting are left to the calling service.
