// CRITICAL: Load .env file BEFORE any other imports
// This ensures secrets.ts can read from process.env when it's imported
import * as dotenv from 'dotenv';

dotenv.config();

import { DataSource } from 'typeorm';
import { SnakeNamingStrategy } from '../common/database/snake-naming.strategy';
import { join } from 'path';

// Import all entities explicitly for migrations
import { UserEntity } from '../v1/user/entities/user.entity';
import { SearchQueryEntity } from '../v1/search/entities/search-query.entity';
import { UserSessionEntity } from '../v1/user-session/entities/user-session.entity';
import { UserIntegrationEntity } from '../v1/user-integration/entities/user-integration.entity';
import { UserIntegrationContentEntity } from '../v1/user-integration-content/entities/user-integration-content.entity';
import { EmbeddingConfigEntity } from '../v1/embedding-config/entities/embedding-config.entity';
import { UserIntegrationEmbeddingConfigEntity } from '../v1/user-integration-embedding-config/entities/user-integration-embedding-config.entity';
import { RagConfigEntity } from '../v1/rag-config/entities/rag-config.entity';
import { RagConfigHistoryEntity } from '../v1/rag-config-history/entities/rag-config-history.entity';
import { AgentConfigEntity } from '../v1/agent-config/entities/agent-config.entity';
import { AgentConfigHistoryEntity } from '../v1/agent-config/entities/agent-config-history.entity';
import { RagOutputEntity } from '../v1/rag-output/entities/rag-output.entity';
import { AgentOutputEntity } from '../v1/agent-output/entities/agent-output.entity';
import { IntegrationConfigEntity } from '../v1/integration-config/entities/integration-config.entity';
import { ApiKeyEntity } from '../v1/api-key/entities/api-key.entity';
import { UserIntegrationContentTaskEntity } from '../v1/user-integration-content-task/entities/user-integration-content-task.entity';
import { OauthClientEntity } from '../v1/oauth-client/entities/oauth-client.entity';
import { OauthConsentEntity } from '../v1/oauth-consent/entities/oauth-consent.entity';
import { OauthAccessTokenEntity } from '../v1/oauth-access-token/entities/oauth-access-token.entity';
import { OauthRefreshTokenEntity } from '../v1/oauth-refresh-token/entities/oauth-refresh-token.entity';
import { TutorialStatusEntity } from '../v1/tutorial-status/entities/tutorial-status.entity';
import { RerankConfigEntity } from '../v1/rerank-config/entities/rerank-config.entity';
import { CitationConfigEntity } from '../v1/citation-config/entities/citation-config.entity';
import { UserSettingEntity } from '../v1/user-setting/entities/user-setting.entity';
import { OrganizationEntity } from '../v1/organization/entities/organization.entity';
import { OrganizationUserEntity } from '../v1/organization-user/entities/organization-user.entity';
import { TeamEntity } from '../v1/team/entities/team.entity';
import { TeamUserEntity } from '../v1/team-user/entities/team-user.entity';
import { PermissionEntity } from '../v1/permission/entities/permission.entity';
import { OrganizationGrantEntity } from '../v1/organization-grant/entities/organization-grant.entity';
import { TeamUserIntegrationEntity } from '../v1/team-user-integration/entities/team-user-integration.entity';
import { InvitationEntity } from '../v1/invitation/entities/invitation.entity';

// Import centralized secrets configuration
// This import happens AFTER dotenv.config() has loaded the .env file
import {
  POSTGRES_URL,
  POSTGRES_PORT,
  POSTGRES_USERNAME,
  POSTGRES_PASSWORD,
  POSTGRES_DB,
  POSTGRES_SSL,
  NODE_ENV,
} from '../common/config/secrets';
import { postgresSslOption } from '../common/config/deployment';

/**
 * TypeORM DataSource configuration for migrations
 *
 * This configuration is used by the TypeORM CLI for migration operations.
 * It runs independently of the NestJS application runtime.
 *
 * IMPORTANT: Keep this in sync with TypeOrmModule configuration in app.module.ts
 */
export default new DataSource({
  type: 'postgres',
  host: POSTGRES_URL || 'localhost',
  port: parseInt(POSTGRES_PORT || '5432'),
  username: POSTGRES_USERNAME || 'postgres',
  password: POSTGRES_PASSWORD || 'postgres',
  database: POSTGRES_DB || 'canknowpy',
  ssl: postgresSslOption(POSTGRES_SSL),

  // Explicitly list all entities
  // This ensures TypeORM knows the expected schema for migration generation
  entities: [
    UserEntity,
    SearchQueryEntity,
    UserSessionEntity,
    UserIntegrationEntity,
    UserIntegrationContentEntity,
    EmbeddingConfigEntity,
    UserIntegrationEmbeddingConfigEntity,
    RagConfigEntity,
    RagConfigHistoryEntity,
    AgentConfigEntity,
    AgentConfigHistoryEntity,
    RagOutputEntity,
    AgentOutputEntity,
    IntegrationConfigEntity,
    ApiKeyEntity,
    UserIntegrationContentTaskEntity,
    OauthClientEntity,
    OauthConsentEntity,
    OauthAccessTokenEntity,
    OauthRefreshTokenEntity,
    TutorialStatusEntity,
    RerankConfigEntity,
    CitationConfigEntity,
    UserSettingEntity,
    OrganizationEntity,
    OrganizationUserEntity,
    TeamEntity,
    TeamUserEntity,
    PermissionEntity,
    OrganizationGrantEntity,
    TeamUserIntegrationEntity,
    InvitationEntity,
  ],

  // Migration files location
  migrations: [join(__dirname, '../migrations/pg/*{.ts,.js}')],

  // Table name for tracking migration history
  migrationsTableName: 'migrations',

  // Must match app.module.ts's runtime TypeOrmModule config exactly, or
  // migration:generate produces a schema the running app can't query
  // (confirmed by a mismatch that broke user bootstrap in production).
  namingStrategy: new SnakeNamingStrategy(),

  // CRITICAL: Never use synchronize with migrations
  // synchronize auto-alters schema and can cause data loss
  synchronize: false,

  // Enable logging in development for debugging
  logging: NODE_ENV === 'development',
});
