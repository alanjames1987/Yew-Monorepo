import { Command } from 'commander';

const command = new Command('conversation');

command.description('Manage conversations');

command
  .command('test')
  .description('Show command test')
  .action(() => {
    console.log('conversation test');
  });

export { command };