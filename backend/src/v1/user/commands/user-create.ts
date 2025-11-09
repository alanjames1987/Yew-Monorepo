import { Command, CommandRunner, Option } from 'nest-commander';
import { UserService } from '../user.service';
import { UserAlreadyExistsError } from '../user.error';
import { password } from '@inquirer/prompts';

@Command({
  name: 'user:create',
  description: 'Create a new user',
})
export class UserCreateCommand extends CommandRunner {
  constructor(private readonly userService: UserService) {
    super();
    console.log('✓ UserCreateCommand constructor called');
  }

  async run(inputs: string[], options: Record<string, any>): Promise<void> {
    console.log('✓ Run method called');
    console.log('Inputs:', inputs);
    console.log('Options:', options);

    const { email, name } = options;

    console.log('Email:', email);
    console.log('Name:', name);

    try {
      console.log('About to prompt for password...');

      // Prompt for password with masking
      const passwordValue = await password({
        message: 'Password:',
        mask: '*',
      });

      console.log('Password received');

      if (!passwordValue || passwordValue.trim() === '') {
        console.error('✗ Password cannot be empty');
        process.exit(1);
      }

      console.log('Creating user...');

      // Create user
      const user = await this.userService.createOne({
        email,
        name: name || '',
        password: passwordValue,
      });

      console.log('✓ User created successfully');
      console.log(`  ID: ${user.id}`);
      console.log(`  Email: ${user.email}`);
      console.log(`  Name: ${user.name}`);
    } catch (error) {
      console.error('Error occurred:', error);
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
    console.log('✓ parseEmail called with:', val);
    return val;
  }

  @Option({
    flags: '-n, --name <name>',
    description: 'User name',
    required: false,
  })
  parseName(val: string): string {
    console.log('✓ parseName called with:', val);
    return val;
  }
}
