import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { SearchQueryEntity } from '../search/entities/search-query.entity';

import { AgentOutputEntity } from './entities/agent-output.entity';

import {
  AgentOutputSearchQueryNotFoundError,
  AgentOutputAlreadyExistsError,
} from './agent-output.error';
import {
  Caller,
  actingUserId,
  organizationFor,
} from '../../common/permission/caller';
import { assertWrite, secure } from '../../common/permission/secure';
import { agentOutputRecipe } from './agent-output.permission';

// Inputs

export interface ClaimAgentOutputInput {
  caller: Caller;
  searchQueryId: string;
  agentConfigId: string;
}

export interface ReadManyAgentOutputInput {
  caller: Caller;
  skip?: number;
  limit?: number;
  // Standard in* array filter - only include answers for these searches.
  // Omitted = no constraint on search_query_id.
  inSearchQueryIds?: string[];
}

// Service
//
// Owns the agent_output table: the generated agent answer for a search, with a
// create-first / update-last lifecycle. claim() reserves the one slot for a
// search up front (output NULL), complete() fills it in once the agent run
// finishes, and readMany() is the scoped read side. The one-per-search guard
// is enforced both by an explicit pre-check and the unique index (race
// backstop). The SearchQuery repository is injected only to validate that the
// target search exists before claiming.
@Injectable()
export class AgentOutputService {
  constructor(
    @InjectRepository(AgentOutputEntity)
    private readonly agentOutputRepository: Repository<AgentOutputEntity>,
    @InjectRepository(SearchQueryEntity)
    private readonly searchQueryRepository: Repository<SearchQueryEntity>,
  ) {}

  /**
   * Reserve the single agent_output slot for a search (create-first). Inserts
   * a claim row with output = null, to be filled in later by complete().
   * Validates the search exists, enforces one-per-search, and treats a unique
   * constraint violation on insert as "already exists" (race backstop).
   */
  async claim(input: ClaimAgentOutputInput): Promise<AgentOutputEntity> {
    // Only for yourself: the new row's userId is the caller
    const userId = actingUserId(input.caller);
    // In the organization the request runs in, which is the search's
    // (Trello ejNdM3Ei)
    const organizationId = organizationFor(input.caller);
    await assertWrite(
      this.agentOutputRepository.manager,
      agentOutputRecipe,
      'claim',
      input.caller,
      {
        userId,
        organizationId,
      },
    );

    // (a) The target search must exist.
    const searchQueryCount = await this.searchQueryRepository.count({
      where: { id: input.searchQueryId, organizationId },
    });

    if (searchQueryCount === 0) {
      throw new AgentOutputSearchQueryNotFoundError(input.searchQueryId);
    }

    // (b) One agent_output per search_query - explicit pre-check.
    const existingCount = await this.agentOutputRepository.count({
      where: { searchQueryId: input.searchQueryId },
    });

    if (existingCount > 0) {
      throw new AgentOutputAlreadyExistsError(input.searchQueryId);
    }

    // (c) Insert the claim row (output null) and return it.
    const claim = this.agentOutputRepository.create({
      userId,
      organizationId,
      searchQueryId: input.searchQueryId,
      agentConfigId: input.agentConfigId,
      output: null,
    });

    try {
      return await this.agentOutputRepository.save(claim);
    } catch (error: any) {
      // Postgres unique_violation on search_query_id - a concurrent claim won
      // the race between the pre-check above and this insert. Same precise
      // check used elsewhere in this codebase (see TutorialStatusService).
      const pgCode = error?.code || error?.driverError?.code;
      if (pgCode === '23505') {
        throw new AgentOutputAlreadyExistsError(input.searchQueryId);
      }
      throw error;
    }
  }

  /**
   * Fill in the generated answer for a previously-claimed agent_output
   * (update-last). Sets output and bumps updatedAt for the given id.
   */
  async complete(
    caller: Caller,
    id: string,
    output: string,
    completion: Record<string, any> | null = null,
  ): Promise<void> {
    // Only your own claimed row can be completed
    const own = await secure(
      this.agentOutputRepository
        .createQueryBuilder('agentOutput')
        .where('agentOutput.id = :id', { id }),
      agentOutputRecipe,
      'complete',
      caller,
    ).getOne();
    if (!own) {
      return;
    }
    await this.agentOutputRepository.update(id, {
      output,
      completion,
      updatedAt: new Date(),
    });
  }

  /**
   * The caller's agent_output for one search, if any (at most one exists).
   * Used to replay a stored answer instead of running the agent again
   * (qpjOXRxe).
   */
  async readOneForSearch(
    caller: Caller,
    searchQueryId: string,
  ): Promise<AgentOutputEntity | null> {
    return await secure(
      this.agentOutputRepository
        .createQueryBuilder('agentOutput')
        .where('agentOutput.searchQueryId = :searchQueryId', { searchQueryId }),
      agentOutputRecipe,
      'readOneForSearch',
      caller,
    ).getOne();
  }

  /**
   * List a user's agent outputs, newest first. Read-only, scoped to the
   * caller's own rows, with pagination and an optional inSearchQueryIds
   * filter.
   */
  async readMany(
    values: ReadManyAgentOutputInput,
  ): Promise<{ total: number; results: AgentOutputEntity[] }> {
    const queryBuilder =
      this.agentOutputRepository.createQueryBuilder('agentOutput');
    // Only answers this caller's grants reach
    secure(queryBuilder, agentOutputRecipe, 'readMany', values.caller);

    if (values.inSearchQueryIds && values.inSearchQueryIds.length > 0) {
      queryBuilder.andWhere(
        'agentOutput.searchQueryId IN (:...inSearchQueryIds)',
        { inSearchQueryIds: values.inSearchQueryIds },
      );
    }

    const [results, total] = await queryBuilder
      .orderBy('agentOutput.createdAt', 'DESC')
      .skip(values.skip ?? 0)
      .take(values.limit ?? 10)
      .getManyAndCount();

    return { total, results };
  }
}
