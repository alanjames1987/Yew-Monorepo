import {
  buildChatModel,
  UnsupportedChatModelProviderError,
} from "./build-chat-model";

describe("buildChatModel", () => {
  it("throws UnsupportedChatModelProviderError for an unknown provider", async () => {
    await expect(
      buildChatModel("not-a-real-provider", {}, { model: "whatever" }),
    ).rejects.toThrow(UnsupportedChatModelProviderError);
  });

  it("throws before importing anything when config.model is missing", async () => {
    await expect(buildChatModel("openai", {}, {})).rejects.toThrow(
      "config.model is required",
    );
  });
});
