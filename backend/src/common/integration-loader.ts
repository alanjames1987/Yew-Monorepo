import { join, resolve } from 'path';
import { readdirSync, statSync, existsSync } from 'fs';

export interface Integration {
  name: string;
  version: string;
  register(app: any): void;
}

export function loadIntegrations(): Integration[] {
  const integrationsDir = join(process.cwd(), 'src', 'integration');
  const integrations: Integration[] = [];

  for (const dir of readdirSync(integrationsDir)) {
    const integrationRoot = join(integrationsDir, dir);
    if (!statSync(integrationRoot).isDirectory()) continue;

    const entry = join(integrationRoot, 'dist', 'main.js');
    if (!existsSync(entry)) {
      console.warn(`⚠️ No build found for ${dir} — did you run pnpm build?`);
      continue;
    }

    try {
      // Important: resolve deps relative to the integration’s own folder
      const mod = require(require.resolve(entry, { paths: [integrationRoot] }));
      if (mod.plugin) {
        integrations.push(mod.plugin);
        console.log(`✅ Loaded integration: ${mod.plugin.name}`);
      } else {
        console.warn(`⚠️ Integration ${dir} missing 'plugin' export.`);
      }
    } catch (err) {
      console.error(`❌ Failed to load integration ${dir}:`, err);
    }
  }

  return integrations;
}
