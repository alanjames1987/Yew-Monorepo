/**
 * Website configuration
 *
 * Links are configurable via environment variables for different deployments
 */

export const config = {
  // Links
  getStartedUrl: import.meta.env.PUBLIC_GET_STARTED_URL || 'https://docs.yewsearch.com/homelab/getting-started/',
  docsUrl: import.meta.env.PUBLIC_DOCS_URL || 'https://docs.yewsearch.com',
  // The live API reference (Swagger), served by the backend itself.
  apiDocsUrl: import.meta.env.PUBLIC_API_DOCS_URL || 'https://api.yewsearch.com/docs',

  // Site metadata
  siteName: 'Yew Search',
  siteUrl: 'https://www.yewsearch.com',
  description: 'A self-hosted knowledge engine: one place for your knowledge, or your company\'s. Search, summaries, an agent and MCP across all your data.',

  // Social (optional for V1)
  githubUrl: import.meta.env.PUBLIC_GITHUB_URL || '',
  discordUrl: import.meta.env.PUBLIC_DISCORD_URL || '',
};
