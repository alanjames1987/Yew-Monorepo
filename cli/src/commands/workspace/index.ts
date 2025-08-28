import { Command } from 'commander';

const command = new Command('version');

command.description('Manage workspaces');

command
  .command('test')
  .description('Show command test')
  .action(() => {
    console.log('workspace test');
  });

export { command };