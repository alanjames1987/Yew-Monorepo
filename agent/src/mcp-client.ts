// One instance per run, scoped to exactly one user's forwarded credential -
// the agent is stateless between calls, so nothing here is reused across
// requests. This is the ONLY way the agent is allowed to reach Yew's
// data - no direct Postgres/OpenSearch access anywhere in this project.
export class McpClient {
  private client: any;
  private transport: any;
  private connected = false;

  constructor(
    private readonly mcpServerUrl: string,
    private readonly cookie: string,
    // Full `Authorization` header value (e.g. `Bearer <apiKey>`) when the run
    // was API-key authenticated. Takes precedence over the cookie when set.
    private readonly authorization?: string,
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

    /* eslint-disable @typescript-eslint/no-var-requires */
    const { Client } = require("@modelcontextprotocol/sdk/client");
    const {
      StreamableHTTPClientTransport,
    } = require("@modelcontextprotocol/sdk/client/streamableHttp.js");
    /* eslint-enable @typescript-eslint/no-var-requires */

    // Replay whichever credential authenticated the originating request: an
    // API-key Authorization header when present, otherwise the session cookie.
    const authHeaders: Record<string, string> = this.authorization
      ? { Authorization: this.authorization }
      : { Cookie: this.cookie };

    this.client = new Client({ name: "yew-agent", version: "0.0.1" });
    this.transport = new StreamableHTTPClientTransport(
      new URL(this.mcpServerUrl),
      { requestInit: { headers: authHeaders } },
    );

    await this.client.connect(this.transport);
    this.connected = true;
  }

  async listTools(): Promise<
    Array<{ name: string; description?: string; inputSchema: any }>
  > {
    const { tools } = await this.client.listTools();
    return tools;
  }

  // Prefers structuredContent (the real typed payload) and falls back to
  // parsing the JSON embedded in content[0].text - the same resilience
  // this project's MCP server itself was fixed to support, since
  // structuredContent isn't guaranteed to survive every transport/client
  // combination.
  async callTool(name: string, args: Record<string, unknown>): Promise<any> {
    const result = await this.client.callTool({ name, arguments: args });

    if (result.isError) {
      const text = Array.isArray(result.content)
        ? (result.content as any[])
            .map((c) => c?.text)
            .filter(Boolean)
            .join(" ")
        : String(result.content ?? "MCP tool call failed");
      throw new Error(`MCP tool '${name}' failed: ${text}`);
    }

    if (result.structuredContent !== undefined) {
      return result.structuredContent;
    }

    const content = result.content as any;
    const text = Array.isArray(content) ? content[0]?.text : undefined;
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
    return this.callTool("user.me", {});
  }

  async close(): Promise<void> {
    if (!this.connected) return;
    await this.transport.close();
    this.connected = false;
  }
}
