// Ambient shims for the two @modelcontextprotocol/sdk client subpaths this
// test imports. The package only ships type resolution through its
// package.json "exports" map, which this repo's classic
// "moduleResolution": "node" doesn't consult - the runtime `require()`
// resolves both paths fine (verified directly), only TypeScript's static
// resolution can't find them. Loosely typed on purpose: this is a test
// harness dependency, not application code exercising the real API surface.

declare module '@modelcontextprotocol/sdk/client' {
  export class Client {
    constructor(clientInfo: { name: string; version: string }, options?: any);
    connect(transport: any): Promise<void>;
    callTool(params: {
      name: string;
      arguments?: Record<string, unknown>;
    }): Promise<{
      content: unknown;
      structuredContent?: unknown;
      isError?: boolean;
    }>;
    listTools(): Promise<{
      tools: Array<{
        name: string;
        description?: string;
        inputSchema: {
          properties?: Record<string, { description?: string }>;
        };
      }>;
    }>;
  }
}

declare module '@modelcontextprotocol/sdk/client/streamableHttp.js' {
  export class StreamableHTTPClientTransport {
    constructor(url: URL, options?: { requestInit?: RequestInit });
    close(): Promise<void>;
    sessionId?: string;
  }
}
