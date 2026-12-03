import { Command, CommandRunner, Option } from 'nest-commander';
import { UserService } from '../user.service';
import { UserAlreadyExistsError } from '../user.error';
import { password } from '@inquirer/prompts';
import { systemCaller } from '../../../common/permission/caller';

@Command({
  name: 'user:create',
  description: 'Create a new user',
})
export class UserCreateCommand extends CommandRunner {
  constructor(private readonly userService: UserService) {
    super();
  }

  async run(inputs: string[], options: Record<string, any>): Promise<void> {
    const { email, name } = options;

    try {
      // Prompt for password with masking
      const passwordValue = await password({
        message: 'Password:',
        mask: '*',
      });

      if (!passwordValue || passwordValue.trim() === '') {
        console.error('✗ Password cannot be empty');
        process.exit(1);
      }

      // Create user
      const user = await this.userService.createOne({
        caller: systemCaller('the user:create CLI command'),
        email,
        name: name || '',
        password: passwordValue,
      });

      console.log('✓ User created successfully');
      console.log(`  ID: ${user.id}`);
      console.log(`  Email: ${user.email}`);
      console.log(`  Name: ${user.name}`);
    } catch (error) {
      if (error instanceof UserAlreadyExistsError) {
        console.error(`✗ User with email ${email} already exists`);
        process.exit(1);
      }
      const message = error instanceof Error ? error.message : String(error);
      console.error(`✗ Failed to create user: ${message}`);
      process.exit(1);
    }
  }

  @Option({
    flags: '-e, --email <email>',
    description: 'User email address',
    required: true,
  })
  parseEmail(val: string): string {
    return val;
  }

  @Option({
    flags: '-n, --name <name>',
    description: 'User name',
    required: false,
  })
  parseName(val: string): string {
    return val;
  }
}
