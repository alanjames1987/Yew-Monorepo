import { Command, CommandRunner, Option } from 'nest-commander';

import { UserService } from '../../user/user.service';
import { UserNotFoundError } from '../../user/user.error';
import { OrganizationService } from '../organization.service';
import { OrganizationNotFoundError } from '../organization.error';
import { systemCaller } from '../../../common/permission/caller';

// Recovery for a self-hosted install that lost access to an organization's
// owner (Trello KN5RHk0D), like n8n's user-management reset or Mattermost's
// mmctl. Running it on the server is the proof of authority, so it skips
// the owner-only rule the API keeps. The account joins the organization
// first if it isn't a member.
@Command({
  name: 'organization:set-owner',
  description: "Make an account an organization's owner (recovery)",
})
export class OrganizationSetOwnerCommand extends CommandRunner {
  constructor(
    private readonly organizationService: OrganizationService,
    private readonly userService: UserService,
  ) {
    super();
  }

  async run(inputs: string[], options: Record<string, any>): Promise<void> {
    const { organization, email, id } = options;

    if (!organization) {
      console.error('✗ You must provide --organization');
      process.exit(1);
    }
    if (!email && !id) {
      console.error('✗ You must provide either --email or --id');
      process.exit(1);
    }

    try {
      const user = await this.userService.readOne({
        caller: systemCaller('the organization:set-owner CLI command'),
        id,
        email,
      });

      const result = await this.organizationService.setOwner({
        id: organization,
        ownerUserId: user.id,
      });

      console.log('✓ Owner set');
      console.log(`  Organization: ${result.name} (${result.id})`);
      console.log(`  Owner: ${user.email} (${user.id})`);
    } catch (error) {
      if (error instanceof UserNotFoundError) {
        console.error(`✗ User not found: ${id || email}`);
        process.exit(1);
      }
      if (error instanceof OrganizationNotFoundError) {
        console.error(`✗ Organization not found: ${organization}`);
        process.exit(1);
      }
      const message = error instanceof Error ? error.message : String(error);
      console.error(`✗ Failed to set the owner: ${message}`);
      process.exit(1);
    }
  }

  @Option({
    flags: '-o, --organization <id>',
    description: 'Organization ID',
    required: true,
  })
  parseOrganization(val: string): string {
    return val;
  }

  @Option({
    flags: '-e, --email <email>',
    description: 'Email of the new owner',
    required: false,
  })
  parseEmail(val: string): string {
    return val;
  }

  @Option({
    flags: '-i, --id <id>',
    description: 'User ID of the new owner',
    required: false,
  })
  parseId(val: string): string {
    return val;
  }
}
