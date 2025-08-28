import { Command } from 'commander';

const command = new Command('user');

command.description('Manage users');

command
  .command('test')
  .description('Show command test')
  .action(() => {
    console.log('user test');
  });

export { command };