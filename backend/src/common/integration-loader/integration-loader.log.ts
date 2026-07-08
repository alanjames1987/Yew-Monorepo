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
  integrationDirectoryNotFound:
    'Integration directory does not exist at expected path',
  integrationDirectorySkipped:
    'Integration directory skipped - not a valid directory',
  integrationEntryNotFound:
    'Integration entry point file not found - expected src/main.ts or src/main.js in integration directory',
  integrationMissingExport:
    'Integration module loaded successfully but does not export required integration function',
  integrationExportNotFunction:
    'Integration module export is not a function - integration export must be a callable function',
  integrationInvalidStructure:
    'Integration function executed but returned invalid structure - must return object with manifest and Integration properties',
  integrationMissingManifest:
    'Integration function returned structure without manifest property',
  integrationMissingClass:
    'Integration function returned structure without Integration class property',
  integrationLoadedSuccessfully:
    'Integration module loaded successfully and registered in integration map',
  integrationLoadFailed:
    'Integration module failed to load due to error during require or execution',
  integrationSkippedOfflineMode:
    'Integration skipped - requires OAuth and OFFLINE_MODE is enabled',
  integrationIconLoaded:
    'Integration icon file loaded successfully into memory',
  integrationIconNotFound:
    'Integration icon file not found - integration will have null icon',
  integrationIconLoadFailed:
    'Integration icon file failed to load due to read error',

  // getAll
  getAllIntegrationsRetrieving:
    'Retrieving all loaded integrations from loader map',

  // get
  getIntegrationNotFound:
    'Single integration retrieval failed - name not found in loader map',

  // getInstance
  instantiationFailed: 'Failed to instantiate integration $NAME: $ERROR',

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
