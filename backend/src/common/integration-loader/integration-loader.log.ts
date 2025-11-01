import { createLogs } from '../logger/create-logs.helper';

/**
 * Integration Loader Log Messages
 *
 * Each log message is unique across the codebase for easy searchability.
 */
export const integrationLoaderLogs = createLogs('integrationLoaderLogs', {
  // onModuleInit
  serviceInitializing:
    'IntegrationLoaderService initializing and scanning integration directory',
  serviceInitialized: 'IntegrationLoaderService initialization complete',

  // loadIntegrations
  integrationDirectoryNotFound: 'Integration directory not found',
  integrationBuildNotFound:
    'Integration build artifact missing - run pnpm -r build to compile',
  integrationMissingExport:
    'Integration module loaded but missing required integration export',
  integrationLoadedSuccessfully:
    'Integration module loaded and registered in loader map',
  integrationLoadFailed:
    'Integration module failed to load due to error during require',

  // getAll
  getAllIntegrationsRetrieving:
    'Retrieving all loaded integrations from loader map',

  // get
  getIntegrationNotFound:
    'Single integration retrieval failed - name not found in loader map',

  // registerAll
  registerAllIntegrationsStarting:
    'Starting registration of all loaded integrations with application',
  registerAllIntegrationRegistered:
    'Integration registered successfully with application during registerAll',
  registerAllIntegrationFailed:
    'Integration registration failed with error during registerAll',

  // registerOne
  registerOneIntegrationNotFound:
    'Single integration registration aborted - name not found in loader map',
  registerOneIntegrationRegistered:
    'Single integration registered successfully with application',
  registerOneIntegrationFailed:
    'Single integration registration failed with error during registerOne',
});
