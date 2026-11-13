import { MigrationInterface, QueryRunner } from 'typeorm';

// Drops three RFC 7591 registration columns from oauth_client that are static
// for this single-purpose MCP OAuth server: grant_types, response_types, and
// token_endpoint_auth_method. Across all production rows they are uniformly
// ["authorization_code","refresh_token"], ["code"], and "none" respectively,
// and no protocol path ever reads them - the registration handler writes fixed
// literals (never client-supplied), the authorize/token endpoints enforce the
// same values against string literals, and the only reads were echoing them
// back in the registration response. Those response values are now hardcoded
// in oauth-flow.controller.ts. See ticket investigation (2026-11-13).
//
// redirect_uris intentionally stays a jsonb array - it is client-supplied,
// validated by membership on every authorize call, and legitimately variable.
export class DropOauthClientStaticFields1794810000000
  implements MigrationInterface
{
  name = 'DropOauthClientStaticFields1794810000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "oauth_client" DROP COLUMN "grant_types"`,
    );
    await queryRunner.query(
      `ALTER TABLE "oauth_client" DROP COLUMN "response_types"`,
    );
    await queryRunner.query(
      `ALTER TABLE "oauth_client" DROP COLUMN "token_endpoint_auth_method"`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "oauth_client" ADD "grant_types" jsonb NOT NULL DEFAULT '["authorization_code","refresh_token"]'`,
    );
    await queryRunner.query(
      `ALTER TABLE "oauth_client" ADD "response_types" jsonb NOT NULL DEFAULT '["code"]'`,
    );
    await queryRunner.query(
      `ALTER TABLE "oauth_client" ADD "token_endpoint_auth_method" character varying(50) NOT NULL DEFAULT 'none'`,
    );
  }
}
