import { Command } from 'commander';

const command = new Command('user-group');

command.description('Manage user groups');

command
  .command('test')
  .description('Show command test')
  .action(() => {
    console.log('user group test');
  });

export { command };