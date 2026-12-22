import { readdirSync, readFileSync, existsSync } from 'fs';
import { join } from 'path';

import { INTEGRATION_CATEGORIES } from './integration-loader.service';

// The website lists every integration from its manifest, grouped by category
// and described in one line, so each manifest has to have both.
const integrationsDir = join(__dirname, '../../integration');
const manifests = readdirSync(integrationsDir)
  .map((directory) => {
    return join(integrationsDir, directory, 'manifest.json');
  })
  .filter((path) => {
    return existsSync(path);
  })
  .map((path) => {
    return JSON.parse(readFileSync(path, 'utf8'));
  })
  .filter((manifest) => {
    // _base/manifest.json is the template, not an integration
    return manifest.domain;
  });

describe('integration manifests', () => {
  it('finds the integrations', () => {
    expect(manifests.length).toBeGreaterThan(20);
  });

  it.each(
    manifests.map((manifest) => {
      return [manifest.domain, manifest];
    }),
  )('%s has a known category and a plain description', (_domain, manifest) => {
    expect(INTEGRATION_CATEGORIES).toContain(manifest.category);
    expect(manifest.description).not.toMatch(/^Integration (for|to)\b/);
    expect(manifest.description.length).toBeLessThanOrEqual(100);
    expect(manifest.description).not.toMatch(/\.$/);
  });
});
