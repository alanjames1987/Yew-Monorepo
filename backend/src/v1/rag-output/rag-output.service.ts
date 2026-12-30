import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { RagOutputEntity } from './entities/rag-output.entity';
import { SearchQueryEntity } from '../search/entities/search-query.entity';

import {
  RagOutputSearchQueryNotFoundError,
  RagOutputAlreadyExistsError,
} from './rag-output.error';
import {
  Caller,
  actingUserId,
  organizationFor,
} from '../../common/permission/caller';
import { assertWrite, secure } from '../../common/permission/secure';
import { ragOutputRecipe } from './rag-output.permission';
import type { CitedSource } from '../search/search-rag.service';

// Inputs

export interface ClaimRagOutputInput {
  caller: Caller;
  searchQueryId: string;
  ragConfigId: string;
}

export interface ReadManyRagOutputInput {
  caller: Caller;
  skip?: number;
  limit?: number;
  // Standard in* array filter - include only rag_outputs for these searches.
  // Omitted = no constraint on search_query_id.
  inSearchQueryIds?: string[];
}

// Service

@Injectable()
export class RagOutputService {
  constructor(
    @InjectRepository(RagOutputEntity)
    private readonly ragOutputRepository: Repository<RagOutputEntity>,
    @InjectRepository(SearchQueryEntity)
    private readonly searchQueryRepository: Repository<SearchQueryEntity>,
  ) {}

  /**
   * Create-first half of the rag_output lifecycle. Inserts a claim row with
   * `output` NULL for the given search, after checking that (a) the search
   * exists and (b) no rag_output has already been claimed for it. The UNIQUE
   * index on search_query_id is caught and rethrown as
   * RagOutputAlreadyExistsError as a backstop against the check/insert race.
   * @returns the newly claimed rag_output row
   */
  async claim(input: ClaimRagOutputInput): Promise<RagOutputEntity> {
    // Only for yourself: the new row's userId is the caller
    const userId = actingUserId(input.caller);
    // In the organization the request runs in, which is the search's
    // (Trello ejNdM3Ei)
    const organizationId = organizationFor(input.caller);
    await assertWrite(
      this.ragOutputRepository.manager,
      ragOutputRecipe,
      'claim',
      input.caller,
      {
        userId,
        organizationId,
      },
    );

    // (a) The search being summarized must exist.
    const searchQueryCount = await this.searchQueryRepository.count({
      where: { id: input.searchQueryId, organizationId },
    });

    if (searchQueryCount === 0) {
      throw new RagOutputSearchQueryNotFoundError(input.searchQueryId);
    }

    // (b) One rag_output per search_query - fail fast if one already exists.
    const existingCount = await this.ragOutputRepository.count({
      where: { searchQueryId: input.searchQueryId },
    });

    if (existingCount > 0) {
      throw new RagOutputAlreadyExistsError(input.searchQueryId);
    }

    // (c) Insert the claim row with output = null.
    const ragOutput = this.ragOutputRepository.create({
      userId,
      organizationId,
      searchQueryId: input.searchQueryId,
      ragConfigId: input.ragConfigId,
      output: null,
    });

    try {
      return await this.ragOutputRepository.save(ragOutput);
    } catch (error: any) {
      // Postgres unique_violation on search_query_id - a concurrent claim won
      // the race between the existence check above and this insert. Same
      // precise code check used elsewhere (see TutorialStatusService).
      const pgCode = error?.code || error?.driverError?.code;
      if (pgCode === '23505') {
        throw new RagOutputAlreadyExistsError(input.searchQueryId);
      }
      throw error;
    }
  }

  /**
   * Update-last half of the lifecycle. Fills in the generated summary for an
   * already-claimed rag_output; updatedAt advances via @UpdateDateColumn.
   */
  async complete(
    caller: Caller,
    id: string,
    output: string,
    extra: { status?: string; sources?: CitedSource[] } = {},
  ): Promise<void> {
    // Only your own claimed row can be completed
    const own = await secure(
      this.ragOutputRepository
        .createQueryBuilder('ragOutput')
        .where('ragOutput.id = :id', { id }),
      ragOutputRecipe,
      'complete',
      caller,
    ).getOne();
    if (!own) {
      return;
    }
    await this.ragOutputRepository.update(
      { id },
      {
        output,
        status: extra.status ?? null,
        sources: extra.sources ?? null,
      },
    );
  }

  /**
   * The caller's rag_output for one search, if any (at most one exists). Used
   * to replay a stored summary instead of generating it again (qpjOXRxe).
   */
  async readOneForSearch(
    caller: Caller,
    searchQueryId: string,
  ): Promise<RagOutputEntity | null> {
    return await secure(
      this.ragOutputRepository
        .createQueryBuilder('ragOutput')
        .where('ragOutput.searchQueryId = :searchQueryId', { searchQueryId }),
      ragOutputRecipe,
      'readOneForSearch',
      caller,
    ).getOne();
  }

  /**
   * List a user's rag_outputs, newest first. Scoped to the caller's own rows,
   * with an optional inSearchQueryIds IN-filter.
   */
  async readMany(
    input: ReadManyRagOutputInput,
  ): Promise<{ total: number; results: RagOutputEntity[] }> {
    const queryBuilder =
      this.ragOutputRepository.createQueryBuilder('ragOutput');
    // Only answers this caller's grants reach
    secure(queryBuilder, ragOutputRecipe, 'readMany', input.caller);

    if (input.inSearchQueryIds && input.inSearchQueryIds.length > 0) {
      queryBuilder.andWhere(
        'ragOutput.searchQueryId IN (:...inSearchQueryIds)',
        { inSearchQueryIds: input.inSearchQueryIds },
      );
    }

    const [results, total] = await queryBuilder
      .orderBy('ragOutput.createdAt', 'DESC')
      .skip(input.skip ?? 0)
      .take(input.limit ?? 10)
      .getManyAndCount();

    return { total, results };
  }
}
