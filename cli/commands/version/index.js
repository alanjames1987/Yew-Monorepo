const { Command } = require('commander');

const versionCmd = new Command('version');
versionCmd.description('Show version information for various components');

versionCmd
  .command('cli')
  .description('Show CLI version')
  .action(() => {
    console.log('Yew CLI v1.0.0');
  });

versionCmd
  .command('api')
  .description('Show API version')
  .action(async () => {
    try {
      const version = 'test';
      console.log(`Yew API ${version}`);
    } catch (error) {
      console.error('Error fetching API version:', error.message);
    }
  });

versionCmd
  .command('app')
  .description('Show App version')
  .action(async () => {
    try {
      const version = 'test';
      console.log(`Yew App ${version}`);
    } catch (error) {
      console.error('Error fetching App version:', error.message);
    }
  });

versionCmd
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
    } catch (error) {
      console.error('Error fetching remote versions:', error.message);
    }
  });

module.exports = versionCmd;