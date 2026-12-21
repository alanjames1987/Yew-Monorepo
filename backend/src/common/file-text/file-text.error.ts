export type FileTextFailure =
  | 'encrypted' // needs a password
  | 'no-text' // opened fine, but holds no text (a scan, usually)
  | 'too-large'
  | 'unsupported' // binary data, not a format we read
  | 'corrupt';

/** Thrown by a parser that knows why it can't read a file. */
export class FileTextError extends Error {
  constructor(public readonly reason: FileTextFailure) {
    super(`Cannot read file text: ${reason}`);
    this.name = 'FileTextError';
  }
}
