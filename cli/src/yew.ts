#!/usr/bin/env node

import { Command } from 'commander';

import { command as conversationCommand } from './commands/conversation';
import { command as conversationMessageCommand } from './commands/conversation-message';
import { command as groupCommand } from './commands/group';
import { command as sessionCommand } from './commands/session';
import { command as userCommand } from './commands/user';
import { command as userGroupCommand } from './commands/user-group';
import { command as userWorkspaceCommand } from './commands/user-workspace';
import { command as versionCommands } from './commands/version';
import { command as workspaceCommand } from './commands/workspace';

const program = new Command();

program
  .name('yew')
  .description('Yew Search CLI - Manage users, groups, and collections')
  .version('1.0.0');

program.addCommand(conversationCommand);
program.addCommand(conversationMessageCommand);
program.addCommand(groupCommand);
program.addCommand(sessionCommand);
program.addCommand(userCommand);
program.addCommand(userGroupCommand);
program.addCommand(userWorkspaceCommand);
program.addCommand(versionCommands);
program.addCommand(workspaceCommand);

program.parse();