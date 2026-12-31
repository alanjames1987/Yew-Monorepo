// Types only (erased at compile time): the SDK's typesVersions maps these
// paths to its type files. The classes themselves are require()d in
// connect().
import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import type { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

// One tool as MCP's tools/list describes it
export interface McpTool {
  name: string;
  description?: string;
  // JSON Schema for the tool's arguments
  inputSchema: Record<string, unknown>;
}

// Header naming the user search an agent run answers (qpjOXRxe). Must match
// PARENT_SEARCH_QUERY_ID_HEADER in backend/src/mcp/tools/search.tool.ts.
export const PARENT_SEARCH_QUERY_ID_HEADER = "x-canknowpy-parent-search-query-id";

// The headers every MCP call carries: whichever credential authenticated the
// originating request (an API-key Authorization header when present,
// otherwise the session cookie), plus the parent search when there is one.
export function buildMcpHeaders(
  cookie: string,
  authorization?: string,
  parentSearchQueryId?: string,
): Record<string, string> {
  const headers: Record<string, string> = authorization
    ? { Authorization: authorization }
    : { Cookie: cookie };
  if (parentSearchQueryId) {
    headers[PARENT_SEARCH_QUERY_ID_HEADER] = parentSearchQueryId;
  }
  return headers;
}

// One instance per run, scoped to exactly one user's forwarded credential -
// the agent is stateless between calls, so nothing here is reused across
// requests. This is the ONLY way the agent is allowed to reach Canknowpy's
// data - no direct Postgres/OpenSearch access anywhere in this project.
export class McpClient {
  private client!: Client;
  private transport!: StreamableHTTPClientTransport;
  private connected = false;

  constructor(
    private readonly mcpServerUrl: string,
    private readonly cookie: string,
    // Full `Authorization` header value (e.g. `Bearer <apiKey>`) when the run
    // was API-key authenticated. Takes precedence over the cookie when set.
    private readonly authorization?: string,
    // The user search this run answers - see PARENT_SEARCH_QUERY_ID_HEADER.
    private readonly parentSearchQueryId?: string,
  ) {}

  // require(), not import - this project emits plain CommonJS, and a
  // static (or dynamic) `import` of these subpaths fails to type-check:
  // the SDK only publishes type resolution through its package.json
  // "exports" map, which this project's classic "moduleResolution":
  // "node" (inherited from tsconfig.base.json) doesn't consult. A plain
  // require() call is untyped by nature, sidestepping that entirely -
  // the runtime resolution works fine either way (verified directly).
  // connect() must be called before any other method.
  async connect(): Promise<void> {
    if (this.connected) return;

    /* eslint-disable @typescript-eslint/no-require-imports -- see above */
    const { Client } = require("@modelcontextprotocol/sdk/client");
    const {
      StreamableHTTPClientTransport,
    } = require("@modelcontextprotocol/sdk/client/streamableHttp.js");
    /* eslint-enable @typescript-eslint/no-require-imports */

    const authHeaders = buildMcpHeaders(
      this.cookie,
      this.authorization,
      this.parentSearchQueryId,
    );

    this.client = new Client({ name: "canknowpy-agent", version: "0.0.1" });
    this.transport = new StreamableHTTPClientTransport(
      new URL(this.mcpServerUrl),
      { requestInit: { headers: authHeaders } },
    );

    await this.client.connect(this.transport);
    this.connected = true;
  }

  async listTools(): Promise<McpTool[]> {
    const { tools } = await this.client.listTools();
    return tools;
  }

  // Prefers structuredContent (the real typed payload) and falls back to
  // parsing the JSON embedded in content[0].text - the same resilience
  // this project's MCP server itself was fixed to support, since
  // structuredContent isn't guaranteed to survive every transport/client
  // combination.
  // The tool's result: parsed JSON when it has some, else its text
  async callTool(
    name: string,
    args: Record<string, unknown>,
  ): Promise<unknown> {
    const result = await this.client.callTool({ name, arguments: args });

    if (result.isError) {
      const text = Array.isArray(result.content)
        ? (result.content as Array<{ text?: string }>)
            .map((c) => c?.text)
            .filter(Boolean)
            .join(" ")
        : String(result.content ?? "MCP tool call failed");
      throw new Error(`MCP tool '${name}' failed: ${text}`);
    }

    if (result.structuredContent !== undefined) {
      return result.structuredContent;
    }

    const content = result.content as unknown;
    const text = Array.isArray(content)
      ? (content[0] as { text?: unknown } | undefined)?.text
      : undefined;
    if (typeof text === "string") {
      const jsonPart = text.split("\n\n").slice(1).join("\n\n");
      try {
        return JSON.parse(jsonPart || text);
      } catch {
        return text;
      }
    }

    return content;
  }

  // Scripted, host-decided call (not the LLM's choice) - used for the
  // pre-fetch step before the LLM loop ever starts, and for logging
  // identity. Never trust a passed userId field for this - this is the
  // only source of truth for "who is this run actually for."
  async getAuthenticatedUser(): Promise<{
    userId: string;
    name: string;
    email: string;
  }> {
    return (await this.callTool("user.me", {})) as {
      userId: string;
      name: string;
      email: string;
    };
  }

  async close(): Promise<void> {
    if (!this.connected) return;
    await this.transport.close();
    this.connected = false;
  }
}
