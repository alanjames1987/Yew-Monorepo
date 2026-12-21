import { readdirSync } from 'fs';
import { join } from 'path';

// Registration builds every integration with no credentials
// (IntegrationLoaderService.registerAll), so no constructor may throw on them

const root = join(__dirname, '..');
const domains = readdirSync(root, { withFileTypes: true })
  .filter((entry) => {
    return entry.isDirectory() && !entry.name.startsWith('_');
  })
  .map((entry) => {
    return entry.name;
  });

describe('every integration', () => {
  it.each(domains)('%s can be built without credentials', async (domain) => {
    const { integration } = await import(join(root, domain, 'src', 'main'));
    const { Integration } = integration();

    expect(() => {
      return new Integration({});
    }).not.toThrow();
  });
});
