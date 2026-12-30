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

/**
 * The configs in someone's settings in one organization (settings are per
 * organization, Trello ejNdM3Ei), null where none is set.
 */
export async function settingConfigIds(
  manager: EntityManager,
  userId: string,
  organizationId: string,
): Promise<SettingConfigIds> {
  const [row]: Record<string, string | null>[] = await manager.query(
    'SELECT * FROM user_setting WHERE user_id = $1 AND organization_id = $2',
    [userId, organizationId],
  );
  const result = {} as SettingConfigIds;
  for (const kind of CONFIG_KINDS) {
    result[kind] = row?.[COLUMN[kind]] ?? null;
  }
  return result;
}

/**
 * Whether a config is in the caller's own settings in the organization the
 * request runs in, and belongs to that organization (Trello ejNdM3Ei), so
 * they may use it without reading it.
 */
export async function isSettingConfig(
  manager: EntityManager,
  caller: Caller,
  kind: ConfigKind,
  id: string,
): Promise<boolean> {
  if (caller.kind !== 'user' || !caller.organizationId) {
    return false;
  }
  const [row] = await manager.query(
    `SELECT 1 FROM user_setting
     JOIN ${kind}_config config ON config.id = user_setting.${COLUMN[kind]}
     WHERE user_setting.user_id = $1
       AND user_setting.organization_id = $3
       AND config.organization_id = $3
       AND config.id = $2
     LIMIT 1`,
    [caller.userId, id, caller.organizationId],
  );
  return !!row;
}

// Whether the caller can pick a kind of config themselves: read them, which
// covers listing them and loading the one picked (Trello DEKKnFvr). Only
// grants in the organization the request runs in count, since a user
// caller's grants are narrowed to it (Trello ejNdM3Ei).
export function canPickConfigs(caller: Caller, kind: ConfigKind): boolean {
  if (caller.kind !== 'user') {
    return true;
  }
  return caller.grants.some((grant) =>
    grantCovers(grant.permission, `${kind}Config.read`),
  );
}
