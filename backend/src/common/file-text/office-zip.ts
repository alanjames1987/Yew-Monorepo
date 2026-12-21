import { unzipSync } from 'fflate';

import { FileTextError } from './file-text.error';

// A few KB of zip can expand to gigabytes
const MAX_UNZIPPED_BYTES = 500 * 1024 * 1024;

const OLE_SIGNATURE = Buffer.from('d0cf11e0a1b11ae1', 'hex');
const ENCRYPTED_PACKAGE = Buffer.from('EncryptedPackage', 'utf16le');

/**
 * Word, Excel and PowerPoint files are zips. Call this before parsing one: it
 * refuses files that need a password or that would expand to a huge size.
 */
export function assertReadableOfficeZip(bytes: Buffer): void {
  // A password-protected file is an OLE container instead of a zip, as are
  // the older .doc, .xls and .ppt formats
  if (bytes.subarray(0, OLE_SIGNATURE.length).equals(OLE_SIGNATURE)) {
    const isEncrypted = bytes.includes(ENCRYPTED_PACKAGE);
    throw new FileTextError(isEncrypted ? 'encrypted' : 'unsupported');
  }

  let unzippedBytes = 0;
  unzipSync(bytes, {
    filter: (entry) => {
      unzippedBytes += entry.originalSize;
      return false; // only reading the sizes
    },
  });
  if (unzippedBytes > MAX_UNZIPPED_BYTES) {
    throw new FileTextError('too-large');
  }
}
