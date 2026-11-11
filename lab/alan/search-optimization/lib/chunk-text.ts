// Verbatim copy of backend/src/v1/embedding-config/chunk.ts's chunkText()
// - duplicated deliberately, same reasoning as entity-extraction.ts in
// this directory.

export interface TextChunk {
  chunkIndex: number;
  chunkStart: number;
  chunkEnd: number;
  chunkText: string;
}

export function chunkText(
  text: string,
  chunkSize: number,
  chunkOverlap: number,
): TextChunk[] {
  if (!text) {
    return [];
  }

  const size = Math.max(1, Math.floor(chunkSize) || 1);
  const overlap = Math.min(
    Math.max(0, Math.floor(chunkOverlap) || 0),
    size - 1,
  );

  const chunks: TextChunk[] = [];
  let start = 0;
  let chunkIndex = 0;

  while (start < text.length) {
    const end = Math.min(start + size, text.length);

    chunks.push({
      chunkIndex,
      chunkStart: start,
      chunkEnd: end,
      chunkText: text.slice(start, end),
    });

    if (end >= text.length) {
      break;
    }

    start = end - overlap;
    chunkIndex++;
  }

  return chunks;
}
