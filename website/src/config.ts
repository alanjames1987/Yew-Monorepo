/**
 * Website configuration
 *
 * Links are configurable via environment variables for different deployments
 */

export const config = {
  // Links
  getStartedUrl: import.meta.env.PUBLIC_GET_STARTED_URL || 'https://docs.canknowpy.com/homelab/getting-started/',
  docsUrl: import.meta.env.PUBLIC_DOCS_URL || 'https://docs.canknowpy.com',
  // The live API reference (Swagger), served by the backend itself.
  apiDocsUrl: import.meta.env.PUBLIC_API_DOCS_URL || 'https://api.canknowpy.com/docs',

  // Site metadata
  siteName: 'Canknowpy',
  siteUrl: 'https://www.canknowpy.com',
  description: 'Self-hosted search for your scattered knowledge. Search, summaries, an agent and MCP across all your data, on your own hardware.',

  // Social (optional for V1)
  githubUrl: import.meta.env.PUBLIC_GITHUB_URL || 'https://github.com/canknowpy/canknowpy',
  discordUrl: import.meta.env.PUBLIC_DISCORD_URL || '',
};
