import { FileTextError, FileTextFailure } from './file-text.error';
import { DocumentFormat, documentFormat } from './file-types';
import { parseOffice } from './parse-office';
import { parsePdf } from './parse-pdf';
import { parseText } from './parse-text';

// OpenSearch refuses to highlight a field over 1,000,000 characters
// (index.highlight.max_analyzed_offset), which fails the whole search. This
// leaves room for the title and path a connector adds.
export const MAX_FILE_TEXT_LENGTH = 900_000;

export interface FileTextInput {
  bytes: Buffer;
  filename: string;
  mimeType?: string;
  maxBytes?: number;
}

export type FileTextResult =
  | { ok: true; text: string; truncated: boolean }
  | { ok: false; reason: FileTextFailure };

const DOCUMENT_PARSERS: Record<
  DocumentFormat,
  (bytes: Buffer) => Promise<string>
> = {
  pdf: parsePdf,
  docx: parseOffice,
  xlsx: parseOffice,
  pptx: parseOffice,
};

/**
 * The text inside a file. A file that can't be read is a normal result with a
 * reason, not an exception.
 */
export async function extractFileText(
  input: FileTextInput,
): Promise<FileTextResult> {
  const { bytes, filename, mimeType, maxBytes = Infinity } = input;

  if (bytes.length > maxBytes) {
    return { ok: false, reason: 'too-large' };
  }

  const format = documentFormat(filename, mimeType);
  let rawText: string;
  try {
    rawText = format ? await DOCUMENT_PARSERS[format](bytes) : parseText(bytes);
  } catch (error) {
    if (error instanceof FileTextError) {
      return { ok: false, reason: error.reason };
    }
    // The parsing libraries throw many kinds of error for a damaged file
    return { ok: false, reason: 'corrupt' };
  }

  // An empty text file is just empty. A document with no text is usually a
  // scan, which is worth telling apart.
  if (format && !rawText.trim()) {
    return { ok: false, reason: 'no-text' };
  }

  const text = removeUnstorableCharacters(
    rawText.slice(0, MAX_FILE_TEXT_LENGTH),
  );
  return { ok: true, text, truncated: rawText.length > MAX_FILE_TEXT_LENGTH };
}

// Postgres rejects NUL characters and unpaired surrogates in jsonb
function removeUnstorableCharacters(text: string): string {
  return text
    .replaceAll('\0', '')
    .replace(
      /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g,
      '',
    );
}
