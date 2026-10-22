/**
 * Website configuration
 *
 * Links are configurable via environment variables for different deployments
 */

export const config = {
  // Links
  getStartedUrl: import.meta.env.PUBLIC_GET_STARTED_URL || 'https://developers.yewsearch.com/docs/getting-started/',
  docsUrl: import.meta.env.PUBLIC_DOCS_URL || 'https://developers.yewsearch.com',

  // Site metadata
  siteName: 'Yew Search',
  siteUrl: 'https://www.yewsearch.com',
  description: 'Privacy-focused personal search engine. Self-hosted, searchable access to all your data.',

  // Social (optional for V1)
  githubUrl: import.meta.env.PUBLIC_GITHUB_URL || '',
  discordUrl: import.meta.env.PUBLIC_DISCORD_URL || '',
};
