import { Command } from 'commander';

const command = new Command('session');

command.description('Manage sessions');

command
  .command('test')
  .description('Show command test')
  .action(() => {
    console.log('session test');
  });

export { command };