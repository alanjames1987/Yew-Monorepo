import { Command } from 'commander';

const command = new Command('user-workspace');

command.description('Manage user workspaces');

command
  .command('test')
  .description('Show command test')
  .action(() => {
    console.log('user workspace test');
  });

export { command };