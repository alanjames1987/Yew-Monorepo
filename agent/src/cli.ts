import * as dotenv from "dotenv";
dotenv.config();

import * as fs from "fs";
import { uuidv7 } from "uuidv7";

import { AgentBootstrapRequest, AgentStreamEvent } from "./types";

// Thin HTTP client only - no agent logic lives here. Talks directly to
// a running agent server (local or remote), bypassing the backend's
// search/agent route entirely. For local/isolated testing: e.g. run
// MCP_SERVER_URL=https://api.yewsearch.com/mcp pnpm run start:dev in one
// terminal, then this CLI in another, to exercise real agent reasoning
// against real data without deploying anything. See Trello card
// uiO3yWuw for the full design history.

function parseArgs(argv: string[]): { query: string; agentConfigPath: string } {
  const args: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith("--")) {
      args[argv[i].slice(2)] = argv[i + 1];
      i++;
    }
  }

  if (!args.query || !args["agent-config"]) {
    console.error(
      'Usage: pnpm run cli -- --query "<question>" --agent-config <path-to-json>',
    );
    process.exit(1);
  }

  return { query: args.query, agentConfigPath: args["agent-config"] };
}

async function main(): Promise<void> {
  const { query, agentConfigPath } = parseArgs(process.argv.slice(2));

  const cookie = process.env.AGENT_CLI_COOKIE;
  if (!cookie) {
    console.error("AGENT_CLI_COOKIE is required - see .env.example");
    process.exit(1);
  }

  const targetUrl = process.env.AGENT_CLI_TARGET_URL || "http://localhost:8600";
  const agentConfig = JSON.parse(fs.readFileSync(agentConfigPath, "utf-8"));

  const body: AgentBootstrapRequest = {
    version: 1,
    requestId: uuidv7(),
    cookie,
    agentConfig,
    query,
    source: "cli",
  };

  const response = await fetch(`${targetUrl}/run`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!response.ok || !response.body) {
    console.error(`Agent server returned ${response.status}`);
    process.exit(1);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n\n");
    buffer = lines.pop() ?? "";

    for (const line of lines) {
      if (!line.startsWith("data: ")) continue;
      const event: AgentStreamEvent = JSON.parse(line.slice("data: ".length));

      if (event.type === "thought") {
        console.log(`[step ${event.step}] ${event.thought}`);
      } else if (event.type === "action") {
        console.log(`[step ${event.step}] ${event.action}`);
      } else if (event.type === "query") {
        console.log(`[step ${event.step}]   ${JSON.stringify(event.query)}`);
      } else {
        console.log("");
        console.log(`Answer (${event.outcome}, ${event.stepsUsed} steps):`);
        console.log(event.answer);
        if (event.errorDetail) {
          console.error(`  (error detail: ${event.errorDetail})`);
        }
      }
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
