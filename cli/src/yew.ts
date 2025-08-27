#!/usr/bin/env node

import { Command } from 'commander';

import { command as versionCommands } from './commands/version';

const program = new Command();

program
  .name('yew')
  .description('Yew Search CLI - Manage users, groups, and collections')
  .version('1.0.0');

program.addCommand(versionCommands);

program.parse();