export interface TextChunk {
  chunkIndex: number;
  chunkStart: number;
  chunkEnd: number;
  chunkText: string;
}

// One generic chunker for every provider and every content type - no
// per-content-type strategy (see plans/advanced-search-vector-embeddings.md
// "Data model"). Chunk size/overlap are measured in characters, not
// tokens, deliberately so chunking never depends on a provider-specific
// tokenizer - plain string slicing.
export function chunkText(
  text: string,
  chunkSize: number,
  chunkOverlap: number,
): TextChunk[] {
  if (!text) {
    return [];
  }

  const size = Math.max(1, Math.floor(chunkSize) || 1);
  // Overlap can't reach or exceed size - that would stop the window from
  // ever advancing (or advance it backwards), looping forever.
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
