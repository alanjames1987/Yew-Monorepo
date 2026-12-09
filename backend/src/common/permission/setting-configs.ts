import { EntityManager } from 'typeorm';

import { Caller, grantCovers } from './caller';

// The configs in someone's settings (Trello 8rgMr2wW). They pick them
// themselves, or an admin picks them for someone who can't see configs;
// either way that person may search, summarize and ask agents with them
// without being able to read or list any config.
export const CONFIG_KINDS = [
  'embedding',
  'rag',
  'agent',
  'rerank',
  'citation',
] as const;
export type ConfigKind = (typeof CONFIG_KINDS)[number];

export type SettingConfigIds = Record<ConfigKind, string | null>;

const COLUMN: Record<ConfigKind, string> = {
  embedding: 'default_search_embedding_config_id',
  rag: 'default_rag_config_id',
  agent: 'default_agent_config_id',
  rerank: 'default_rerank_config_id',
  citation: 'default_citation_config_id',
};

/** The configs in someone's settings, null where none is set. */
export async function settingConfigIds(
  manager: EntityManager,
  userId: string,
): Promise<SettingConfigIds> {
  const [row]: Record<string, string | null>[] = await manager.query(
    'SELECT * FROM user_setting WHERE user_id = $1',
    [userId],
  );
  const result = {} as SettingConfigIds;
  for (const kind of CONFIG_KINDS) {
    result[kind] = row?.[COLUMN[kind]] ?? null;
  }
  return result;
}

/**
 * Whether a config is in the caller's own settings, in an organization
 * they're still in, so they may use it without reading it.
 */
export async function isSettingConfig(
  manager: EntityManager,
  caller: Caller,
  kind: ConfigKind,
  id: string,
): Promise<boolean> {
  if (caller.kind !== 'user') {
    return false;
  }
  const [row] = await manager.query(
    `SELECT 1 FROM user_setting
     JOIN ${kind}_config config ON config.id = user_setting.${COLUMN[kind]}
     JOIN organization_user
       ON organization_user.organization_id = config.organization_id
      AND organization_user.user_id = user_setting.user_id
     WHERE user_setting.user_id = $1 AND config.id = $2
     LIMIT 1`,
    [caller.userId, id],
  );
  return !!row;
}

// Whether the caller can pick a kind of config themselves: list them and
// read the one picked. Someone who can only list them (QapeQbl2) can't use
// what they'd pick, so they search with their settings too.
export function canPickConfigs(caller: Caller, kind: ConfigKind): boolean {
  if (caller.kind !== 'user') {
    return true;
  }
  return ['readMany', 'readOne'].every((action) =>
    caller.grants.some((grant) =>
      grantCovers(grant.permission, `${kind}Config.${action}`),
    ),
  );
}
