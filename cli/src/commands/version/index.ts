import { Command } from 'commander';

const command = new Command('version');

command.description('Show version information for various components');

command
  .command('test')
  .description('Show command test')
  .action(() => {
    console.log('version test');
  });

command
  .command('cli')
  .description('Show CLI version')
  .action(() => {
    console.log('1.0.0');
  });

command
  .command('api')
  .description('Show API version')
  .action(async () => {
    try {
      const version = 'test';
      console.log(`${version}`);
    } catch (error: any) {
      console.error('Error fetching API version:', error.message);
    }
  });

command
  .command('app')
  .description('Show App version')
  .action(async () => {
    try {
      const version = 'test';
      console.log(`${version}`);
    } catch (error: any) {
      console.error('Error fetching App version:', error.message);
    }
  });

command
  .command('all')
  .description('Show all component versions')
  .action(async () => {
    console.log('Yew CLI v1.0.0');
    try {
      const [apiVersion, appVersion] = await Promise.all([
        'test',
        'test'
      ]);
      console.log(`Yew API ${apiVersion}`);
      console.log(`Yew App ${appVersion}`);
    } catch (error: any) {
      console.error('Error fetching remote versions:', error.message);
    }
  });

export { command };