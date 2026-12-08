import { EntityManager } from 'typeorm';

import { Caller, grantCovers } from './caller';

// The configs a team searches with (Trello 8rgMr2wW). An admin sets them on
// the team; people on it search, summarize and ask agents with them without
// being able to read or even list the configs themselves.
export const CONFIG_KINDS = [
  'embedding',
  'rag',
  'agent',
  'rerank',
  'citation',
] as const;
export type ConfigKind = (typeof CONFIG_KINDS)[number];

export type TeamDefaultConfigIds = Record<ConfigKind, string | null>;

const COLUMN: Record<ConfigKind, string> = {
  embedding: 'embedding_config_id',
  rag: 'rag_config_id',
  agent: 'agent_config_id',
  rerank: 'rerank_config_id',
  citation: 'citation_config_id',
};

/**
 * A person's default configs, from the teams they're on. Named teams win
 * over the default (Main) team, then by name; for each kind the first team
 * that sets one decides.
 */
export async function teamDefaultConfigIds(
  manager: EntityManager,
  userId: string,
): Promise<TeamDefaultConfigIds> {
  const rows: Record<string, string | null>[] = await manager.query(
    `SELECT team_config.*
     FROM team_config
     JOIN team ON team.id = team_config.team_id
     JOIN team_user ON team_user.team_id = team_config.team_id
     WHERE team_user.user_id = $1
     ORDER BY team.is_default ASC, team.name ASC`,
    [userId],
  );
  const result = {} as TeamDefaultConfigIds;
  for (const kind of CONFIG_KINDS) {
    result[kind] =
      rows.find((row) => row[COLUMN[kind]])?.[COLUMN[kind]] ?? null;
  }
  return result;
}

/**
 * Whether a config is one of the caller's team defaults, so they may use it
 * (search, summaries, agents) without being able to read it.
 */
export async function isTeamDefaultConfig(
  manager: EntityManager,
  caller: Caller,
  kind: ConfigKind,
  id: string,
): Promise<boolean> {
  if (caller.kind !== 'user') {
    return false;
  }
  const [row] = await manager.query(
    `SELECT 1 FROM team_config
     JOIN team_user ON team_user.team_id = team_config.team_id
     WHERE team_user.user_id = $1 AND team_config.${COLUMN[kind]} = $2
     LIMIT 1`,
    [caller.userId, id],
  );
  return !!row;
}

// Whether the caller can list a kind of config anywhere, which is what
// lets them pick one themselves
export function canListConfigs(caller: Caller, kind: ConfigKind): boolean {
  if (caller.kind !== 'user') {
    return true;
  }
  const required = `${kind}Config.readMany`;
  return caller.grants.some((grant) => grantCovers(grant.permission, required));
}
