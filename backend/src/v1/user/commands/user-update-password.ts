import { Command, CommandRunner, Option } from 'nest-commander';
import { password } from '@inquirer/prompts';
import { UserService } from '../user.service';
import { UserNotFoundError } from '../user.error';

@Command({
  name: 'user:update-password',
  description: "Update a user's password",
})
export class UserUpdatePasswordCommand extends CommandRunner {
  constructor(private readonly userService: UserService) {
    super();
  }

  async run(inputs: string[], options: Record<string, any>): Promise<void> {
    const { email, id } = options;

    // Validate that at least one identifier is provided
    if (!email && !id) {
      console.error('✗ You must provide either --email or --id');
      process.exit(1);
    }

    try {
      // Prompt for new password with masking
      const passwordValue = await password({
        message: 'New password:',
        mask: '*',
      });

      if (!passwordValue || passwordValue.trim() === '') {
        console.error('✗ Password cannot be empty');
        process.exit(1);
      }

      // Confirm password
      const confirmPasswordValue = await password({
        message: 'Confirm password:',
        mask: '*',
      });

      if (passwordValue !== confirmPasswordValue) {
        console.error('✗ Passwords do not match');
        process.exit(1);
      }

      // Update password
      const user = await this.userService.updatePassword({
        id,
        email,
        password: passwordValue,
      });

      console.log('✓ Password updated successfully');
      console.log(`  User ID: ${user.id}`);
      console.log(`  Email: ${user.email}`);
    } catch (error) {
      if (error instanceof UserNotFoundError) {
        const identifier = id || email;
        console.error(`✗ User not found: ${identifier}`);
        process.exit(1);
      }
      const message = error instanceof Error ? error.message : String(error);
      console.error(`✗ Failed to update password: ${message}`);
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
    flags: '-i, --id <id>',
    description: 'User ID',
    required: false,
  })
  parseId(val: string): string {
    return val;
  }
}
