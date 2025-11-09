# CLI Commands Standards

CLI commands let you run administrative tasks directly on the server (like Mattermost CLI or GitLab Rails console). They have direct access to services and the database without needing HTTP or authentication.

## Core Principles

**Commands run server-side**
CLI commands run locally or via SSH on the server. They're for admin tasks, not remote API access.

**Commands live with their domain**
Each module can have a `commands/` folder alongside `dto/` and `entities/`.

**Direct service access**
Commands inject services directly. No HTTP, no auth, no DTOs - just call service methods.

**Use nest-commander**
We use `nest-commander` for CLI commands. It's actively maintained and integrates well with NestJS.

## File Structure

Commands live in a `commands/` folder within each domain module:

```
src/
├── cli/
│   ├── cli.module.ts        # Imports all command modules
│   └── cli.ts               # CLI entry point
├── v1/
│   ├── user/
│   │   ├── commands/
│   │   │   ├── user-create.ts
│   │   │   └── user-reset-password.ts
│   │   ├── dto/
│   │   ├── user.service.ts
│   │   ├── user.controller.ts
│   │   └── user.module.ts
│   ├── user-integration/
│   │   ├── commands/
│   │   │   └── user-integration-create-hello-world.ts
│   │   └── ...
└── app.module.ts
```

## Naming Convention

**Files**: `module-action-detail.ts` where `module` is the full module folder name (kebab-case)
- `user-create.ts`
- `user-reset-password.ts`
- `user-integration-create-hello-world.ts`

**Classes**: Match the file name in PascalCase
- `UserCreateCommand`
- `UserResetPasswordCommand`
- `UserIntegrationCreateHelloWorldCommand`

**Command names**: Use colon separator (can be shorter than filename)
- `user:create`
- `user:reset-password`
- `integration:create-hello-world`

## Basic Command

Commands extend `CommandRunner` and implement the `run()` method.

```typescript
// src/v1/user/commands/user-create.ts
import { Command, CommandRunner, Option } from 'nest-commander';
import { UserService } from '../user.service';

@Command({
  name: 'user:create',
  description: 'Create a new user',
})
export class UserCreateCommand extends CommandRunner {
  constructor(private readonly userService: UserService) {
    super();
  }

  async run(inputs: string[], options: Record<string, any>): Promise<void> {
    try {
      const user = await this.userService.createOne({
        email: options.email,
        name: options.name,
      });

      console.log(`✓ User created: ${user.id}`);
      console.log(`  Email: ${user.email}`);
    } catch (error) {
      console.error(`✗ Failed: ${error.message}`);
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
    required: true,
  })
  parseName(val: string): string {
    return val;
  }
}
```

## Setup

**1. Install nest-commander**
```bash
npm install nest-commander
```

**2. Create CLI module** - `src/cli/cli.module.ts`
```typescript
import { Module } from '@nestjs/common';
import { UserModule } from '../v1/user/user.module';
import { UserIntegrationModule } from '../v1/user-integration/user-integration.module';
import { UserCreateCommand } from '../v1/user/commands/user-create';
import { UserIntegrationCreateHelloWorldCommand } from '../v1/user-integration/commands/user-integration-create-hello-world';

@Module({
  imports: [UserModule, UserIntegrationModule],
  providers: [UserCreateCommand, UserIntegrationCreateHelloWorldCommand],
})
export class CliModule {}
```

**3. Create CLI entry point** - `src/cli/cli.ts`
```typescript
import { CommandFactory } from 'nest-commander';
import { CliModule } from './cli.module';

async function bootstrap() {
  await CommandFactory.run(CliModule);
}

bootstrap();
```

**4. Add package.json script**
```json
{
  "scripts": {
    "cli": "ts-node -r tsconfig-paths/register src/cli/cli.ts"
  }
}
```

**5. Run commands**
```bash
npm run cli user:create --email="test@example.com" --name="Test User"
npm run cli integration:create-hello-world
npm run cli --help
```

## Complex Command Example

Commands can depend on multiple services. This example creates a test integration.

```typescript
// src/v1/user-integration/commands/user-integration-create-hello-world.ts
import { Command, CommandRunner } from 'nest-commander';
import { UserService } from '../../user/user.service';
import { UserIntegrationService } from '../user-integration.service';

@Command({
  name: 'integration:create-hello-world',
  description: 'Create hello-world test integration',
})
export class UserIntegrationCreateHelloWorldCommand extends CommandRunner {
  constructor(
    private readonly userService: UserService,
    private readonly integrationService: UserIntegrationService,
  ) {
    super();
  }

  async run(): Promise<void> {
    try {
      // Create or find test user
      let user;
      const { results } = await this.userService.readMany({
        inEmails: ['test@example.com'],
        limit: 1,
      });

      if (results.length > 0) {
        user = results[0];
      } else {
        user = await this.userService.createOne({
          email: 'test@example.com',
          name: 'Test User',
        });
      }

      // Create integration
      const integration = await this.integrationService.createOne({
        userId: user.id,
        integrationDomain: 'hello-world',
        credentials: {},
        syncStatus: 'active',
        nextSyncAt: new Date(),
        pollIntervalMinutes: 1,
      });

      console.log('✓ Test integration created');
      console.log(`  ID: ${integration.id}`);
      console.log(`  Next sync: ${integration.nextSyncAt.toISOString()}`);
    } catch (error) {
      console.error(`✗ Failed: ${error.message}`);
      process.exit(1);
    }
  }
}
```

## Anti-Patterns

**❌ Don't skip error handling**
Always catch errors and exit with non-zero code.
```typescript
// Bad
async run() {
  const user = await this.service.createOne({...});  // Crashes on error
}

// Good
async run() {
  try {
    const user = await this.service.createOne({...});
    console.log(`✓ Created: ${user.id}`);
  } catch (error) {
    console.error(`✗ Failed: ${error.message}`);
    process.exit(1);
  }
}
```

**❌ Don't duplicate service logic**
Use existing services, don't reimplement.
```typescript
// Bad - duplicate validation and database logic
async run() {
  const user = await this.repository.save({...});
}

// Good - use service
async run() {
  const user = await this.userService.createOne({...});
}
```

**Other common mistakes:**
- ❌ Not using checkmarks/crosses in output (✓/✗)
- ❌ Not calling `process.exit(1)` on errors
- ❌ Not importing command modules into CliModule
- ❌ Using generic names like `seed` instead of specific actions
- ❌ Not using full module name in filename (e.g., `integration-create.ts` instead of `user-integration-create.ts`)
