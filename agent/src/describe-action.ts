// Pure, deterministic mapping from an MCP tool call to a short,
// human-readable phrase - no LLM involved. Lives in the agent, not the
// backend (a dumb byte-for-byte SSE relay) or the frontend (which would
// otherwise have to duplicate this in every place agent output
// renders). See Trello card for the full design history.
export function describeAction(
  toolName: string,
  args: Record<string, unknown>,
): string {
  switch (toolName) {
    case "search":
      return typeof args?.q === "string"
        ? `Searching for "${args.q}"...`
        : "Searching...";
    case "userIntegrationContent.readOne":
      return "Reading content...";
    case "userIntegration.readOne":
      return "Checking integration details...";
    case "userIntegration.readMany":
      return "Checking your connected integrations...";
    case "user.me":
      return "Checking who this run is for...";
    default:
      return `Running ${toolName}...`;
  }
}
