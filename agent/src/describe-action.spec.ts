import { describeAction } from "./describe-action";

describe("describeAction", () => {
  it("quotes the query for a search call", () => {
    expect(describeAction("search", { q: "Qi episode March Hare" })).toBe(
      'Searching for "Qi episode March Hare"...',
    );
  });

  it("falls back to a generic phrase when search has no q", () => {
    expect(describeAction("search", {})).toBe("Searching...");
  });

  it("describes userIntegrationContent.readOne generically, not by id", () => {
    expect(
      describeAction("userIntegrationContent.readOne", {
        userIntegrationContentId: "abc-123",
      }),
    ).toBe("Reading content...");
  });

  it("describes userIntegration.readOne", () => {
    expect(
      describeAction("userIntegration.readOne", {
        userIntegrationId: "abc-123",
      }),
    ).toBe("Checking integration details...");
  });

  it("describes userIntegration.readMany", () => {
    expect(describeAction("userIntegration.readMany", {})).toBe(
      "Checking your connected integrations...",
    );
  });

  it("describes user.me", () => {
    expect(describeAction("user.me", {})).toBe(
      "Checking who this run is for...",
    );
  });

  it("falls back to a generic running phrase for an unknown tool", () => {
    expect(describeAction("some.futureTool", { x: 1 })).toBe(
      "Running some.futureTool...",
    );
  });
});
