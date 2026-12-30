import { withOrganization } from "./agent-loop";

// The agent calls MCP in the organization the search runs in (Trello
// ejNdM3Ei), so a run on a browser's cookie stays there
describe("withOrganization", () => {
  it("adds the organization to the MCP address", () => {
    expect(withOrganization("http://backend:3000/mcp", "org-1")).toBe(
      "http://backend:3000/mcp?organizationId=org-1",
    );
  });

  it("keeps a query the address already has", () => {
    expect(withOrganization("http://backend:3000/mcp?x=1", "org-1")).toBe(
      "http://backend:3000/mcp?x=1&organizationId=org-1",
    );
  });

  it("leaves the address alone without one", () => {
    expect(withOrganization("http://backend:3000/mcp")).toBe(
      "http://backend:3000/mcp",
    );
  });
});
