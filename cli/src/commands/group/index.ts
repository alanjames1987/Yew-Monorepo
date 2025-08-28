import { Command } from 'commander';

const command = new Command('group');

command.description('Manage groups');

command
  .command('test')
  .description('Show command test')
  .action(() => {
    console.log('group test');
  });

export { command };