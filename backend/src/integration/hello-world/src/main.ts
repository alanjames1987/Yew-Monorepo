import * as dotenv from 'dotenv';

dotenv.config();

export const plugin = {
  name: 'hello-world',
  version: '1.0.0',
  register(app: any) {
    console.log('👋 Hello World Integration Registered!');
    // you can use app.use(), app.get(), etc. here if you want to attach to Nest’s app
  },
};
