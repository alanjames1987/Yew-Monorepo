// MCP tools return structuredContent for clients that honor outputSchema,
// but content[] text blocks are the only channel every client is
// guaranteed to feed back into the model - some clients/models never
// surface structuredContent at all (confirmed against a real client using
// a smaller model: it saw "Returned 16 of 16 result(s)." and had no way
// to read the actual titles/ids/timestamps). Always serializing the same
// data as JSON into a text block keeps both channels in sync instead of
// silently depending on client support for the newer structured channel.
export function mcpToolResult<T>(
  structuredContent: T,
  summary: string,
): { content: [{ type: 'text'; text: string }]; structuredContent: T } {
  return {
    content: [
      {
        type: 'text' as const,
        text: `${summary}\n\n${JSON.stringify(structuredContent)}`,
      },
    ],
    structuredContent,
  };
}
