import { Command } from 'commander';

const command = new Command('conversation-message');

command.description('Manage conversation messages');

command
  .command('test')
  .description('Show command test')
  .action(() => {
    console.log('conversation message test');
  });

export { command };