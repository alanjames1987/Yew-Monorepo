import * as dotenv from "dotenv";
dotenv.config();

import express, { Request, Response } from "express";

import { runAgent } from "./agent-loop";
import { AgentBootstrapRequest, AgentStreamEvent } from "./types";

const HTTP_PORT = parseInt(process.env.HTTP_PORT || "8600", 10);
const MCP_SERVER_URL = process.env.MCP_SERVER_URL || "";
const WATCHDOG_TIMEOUT_MS = parseInt(
  process.env.WATCHDOG_TIMEOUT_MS || "60000",
  10,
);

if (!MCP_SERVER_URL) {
  // Fail fast at boot, not on the first request - never hardcoded, see
  // the "MCP server URL: environment variable" decision on Trello card
  // uiO3yWuw.
  throw new Error("MCP_SERVER_URL environment variable is required");
}

function isValidBootstrapRequest(body: any): body is AgentBootstrapRequest {
  return (
    body &&
    body.version === 1 &&
    typeof body.requestId === "string" &&
    typeof body.cookie === "string" &&
    typeof body.query === "string" &&
    body.agentConfig &&
    typeof body.agentConfig.provider === "string" &&
    typeof body.agentConfig.maxSteps === "number" &&
    (body.source === "api" || body.source === "cli")
  );
}

export function createApp(): express.Express {
  const app = express();
  app.use(express.json());

  app.get("/health", (_req: Request, res: Response) => {
    res.status(200).json({ status: "ok" });
  });

  app.post("/run", (req: Request, res: Response) => {
    const body = req.body;

    if (!isValidBootstrapRequest(body)) {
      // Rejected before the stream opens - a plain JSON 400, not an SSE
      // event, since no run ever started.
      res.status(400).json({ error: "invalid_bootstrap_request" });
      return;
    }

    res.status(200);
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    // Disables any compression middleware/proxy from buffering the
    // whole response before sending - see the "SSE buffering" note on
    // Trello card uiO3yWuw. Belt-and-suspenders at the app layer; the
    // real fix if this ever surfaces in production is at the
    // Traefik/homelab deployment layer, not here.
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    const onEvent = (event: AgentStreamEvent): void => {
      res.write(`data: ${JSON.stringify(event)}\n\n`);
      if (event.type === "completion") {
        res.end();
      }
    };

    runAgent(body, {
      mcpServerUrl: MCP_SERVER_URL,
      watchdogTimeoutMs: WATCHDOG_TIMEOUT_MS,
      onEvent,
    }).catch(() => {
      // runAgent() always emits a completion event itself, even on
      // error - this catch is only a last-resort guard against a bug in
      // runAgent() throwing before it gets the chance to.
      if (!res.writableEnded) res.end();
    });

    // res, not req: req's 'close' fires once the request body finishes
    // being read, which for a small fully-buffered POST happens almost
    // immediately - long before the client has actually disconnected
    // from the response. That caused the response to be ended right
    // after headers were flushed, before runAgent() ever got to emit an
    // event, while runAgent() itself kept running orphaned in the
    // background. res's 'close' fires on the actual connection closing.
    res.on("close", () => {
      if (!res.writableEnded) res.end();
    });
  });

  return app;
}

if (require.main === module) {
  const app = createApp();
  app.listen(HTTP_PORT, () => {
    // eslint-disable-next-line no-console
    console.log(
      JSON.stringify({ msg: "agent.server.started", port: HTTP_PORT }),
    );
  });
}
