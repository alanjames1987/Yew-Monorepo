import { buildMcpHeaders, PARENT_SEARCH_QUERY_ID_HEADER } from "./mcp-client";

describe("buildMcpHeaders", () => {
  it("forwards the session cookie when there is no API key", () => {
    expect(buildMcpHeaders("connect.sid=abc")).toEqual({
      Cookie: "connect.sid=abc",
    });
  });

  it("prefers the Authorization header over the cookie", () => {
    expect(buildMcpHeaders("connect.sid=abc", "Bearer test_key")).toEqual({
      Authorization: "Bearer test_key",
    });
  });

  it("adds the parent search id when the run answers a search", () => {
    const id = "123e4567-e89b-42d3-a456-426614174000";
    expect(buildMcpHeaders("connect.sid=abc", undefined, id)).toEqual({
      Cookie: "connect.sid=abc",
      [PARENT_SEARCH_QUERY_ID_HEADER]: id,
    });
    expect(PARENT_SEARCH_QUERY_ID_HEADER).toBe("x-canknowpy-parent-search-query-id");
  });
});
