import { FileTextError } from './file-text.error';

const SNIFF_BYTES = 8192;

export function parseText(bytes: Buffer): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes);
  }
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(bytes);
  }

  // Text never contains a NUL byte. This catches binary files that share an
  // extension with text ones, such as .ts and .sub videos.
  if (bytes.subarray(0, SNIFF_BYTES).includes(0)) {
    throw new FileTextError('unsupported');
  }

  // Also drops a UTF-8 byte order mark
  return new TextDecoder('utf-8').decode(bytes);
}
