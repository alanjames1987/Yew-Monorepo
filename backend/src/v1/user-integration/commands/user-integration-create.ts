import { Command, CommandRunner, Option } from 'nest-commander';
import { UserService } from '../../user/user.service';
import { UserIntegrationService } from '../user-integration.service';
import {
  UserIntegrationSyncStatus,
  UserIntegrationStatus,
} from '../entities/user-integration.entity';
import { UserNotFoundError } from '../../user/user.error';
import { UserIntegrationAlreadyExistsError } from '../user-integration.error';

@Command({
  name: 'user-integration:create',
  description: 'Create a user integration',
})
export class UserIntegrationCreateCommand extends CommandRunner {
  constructor(
    private readonly userService: UserService,
    private readonly integrationService: UserIntegrationService,
  ) {
    super();
  }

  async run(inputs: string[], options: Record<string, any>): Promise<void> {
    const { email, userId, domain } = options;

    // Validate that at least one user identifier is provided
    if (!email && !userId) {
      console.error('✗ You must provide either --email or --user-id');
      process.exit(1);
    }

    if (!domain) {
      console.error('✗ You must provide --domain (e.g., hello-world, gmail)');
      process.exit(1);
    }

    try {
      // Find user by email or id
      let user;
      if (userId) {
        user = await this.userService.readOne({ id: userId });
      } else {
        const { results } = await this.userService.readMany({
          email,
          limit: 1,
        });
        if (results.length === 0) {
          throw new UserNotFoundError(email!);
        }
        user = results[0];
      }

      // Create the integration
      const integration = await this.integrationService.createOne({
        userId: user.id,
        integrationId: domain, // For simplicity, use domain as ID
        integrationDomain: domain,
        credentials: {}, // Empty credentials for hello-world
        config: {},
        meta: {},
        status: UserIntegrationStatus.ACTIVE,
      });

      console.log('✓ User integration created successfully');
      console.log(`  Integration ID: ${integration.id}`);
      console.log(`  User: ${user.email} (${user.id})`);
      console.log(`  Domain: ${integration.integrationDomain}`);
      console.log(`  Status: ${integration.status}`);
      console.log(`  Sync Status: ${integration.syncStatus}`);
      console.log(
        `  Poll Interval: ${integration.pollIntervalMinutes} minutes`,
      );
      if (integration.nextSyncAt) {
        console.log(`  Next Sync: ${integration.nextSyncAt.toISOString()}`);
      }
    } catch (error) {
      if (error instanceof UserNotFoundError) {
        const identifier = userId || email;
        console.error(`✗ User not found: ${identifier}`);
        process.exit(1);
      }
      if (error instanceof UserIntegrationAlreadyExistsError) {
        console.error(`✗ Integration already exists for this user and domain`);
        process.exit(1);
      }
      const message = error instanceof Error ? error.message : String(error);
      console.error(`✗ Failed to create integration: ${message}`);
      process.exit(1);
    }
  }

  @Option({
    flags: '-e, --email <email>',
    description: 'User email address',
    required: false,
  })
  parseEmail(val: string): string {
    return val;
  }

  @Option({
    flags: '-u, --user-id <userId>',
    description: 'User ID',
    required: false,
  })
  parseUserId(val: string): string {
    return val;
  }

  @Option({
    flags: '-d, --domain <domain>',
    description: 'Integration domain (e.g., hello-world, gmail)',
    required: true,
  })
  parseDomain(val: string): string {
    return val;
  }
}
