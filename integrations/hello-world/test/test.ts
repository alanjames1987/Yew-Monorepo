import * as path from 'path';
import * as dotenv from 'dotenv';

dotenv.config({
  path: path.resolve(__dirname, '../.env'),
  // override to get USER to work
  // otherwise the logged in system user will be used
  override: true,
});

describe('Hello World Integration', () => {
  it('should pass', async () => {
    expect(true).toBe(true);
  });

});
