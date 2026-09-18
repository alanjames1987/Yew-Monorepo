import { McpStrategy, StreamableHttpTransport } from '@rekog/mcp-nest';

// Module-level singletons, per @rekog/mcp-nest's Quick Start - the strategy
// is the whole MCP server configuration (there is no McpModule). Both the
// transport and strategy are constructed once here so main.ts
// (setHttpAdapter/connectMicroservice) and mcp-http.controller.ts
// (McpHttpControllerFor, which needs the transport specifically) reference
// the same instances.
export const mcpTransport = new StreamableHttpTransport();

export const mcpStrategy = new McpStrategy({
  name: 'yew-search-mcp',
  version: '0.0.1-experimental',
  transports: [mcpTransport],
});
