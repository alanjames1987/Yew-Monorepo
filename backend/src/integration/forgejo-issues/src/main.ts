import manifest from '../manifest.json';

import { GiteaIssuesIntegration } from '../../gitea-issues/src/main';
import type {
  IntegrationExport,
  IntegrationManifest,
} from '../../../common/integration-loader/integration-loader.service';

/**
 * Forgejo is a fork of Gitea and serves the same API, so this is Gitea Issues
 * under Forgejo's own name and domain. A fix only Forgejo needs goes here.
 */
export class ForgejoIssuesIntegration extends GiteaIssuesIntegration {
  constructor(...args: ConstructorParameters<typeof GiteaIssuesIntegration>) {
    // The loader passes this manifest; anything else gets it by default
    args[6] ??= manifest as IntegrationManifest;
    super(...args);
  }
}

export const integration: IntegrationExport = () => {
  return {
    // JSON imports widen string literals (authType, display)
    manifest: manifest as IntegrationManifest,
    Integration: ForgejoIssuesIntegration,
  };
};
