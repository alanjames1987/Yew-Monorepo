// unpdf only declares its types through package.json "exports", which this
// project's moduleResolution ("node") doesn't read
// eslint-disable-next-line @typescript-eslint/triple-slash-reference
/// <reference path="./unpdf.d.ts" />
import { extractFormFields, extractText, getDocumentProxy } from 'unpdf';

import { FileTextError } from './file-text.error';

// unpdf finds the character maps it needs for Chinese, Japanese and Korean
// text in the pdfjs-dist package. Nothing imports that package here, but
// without it that text is silently left out.

/** Every page's text, then the values filled in to the PDF's form. */
export async function parsePdf(bytes: Buffer): Promise<string> {
  try {
    // PDF.js takes ownership of the array it's given, so it gets a copy
    const pdf = await getDocumentProxy(new Uint8Array(bytes));
    try {
      const { text: pages } = await extractText(pdf);
      const fields = await extractFormFields(pdf);
      const formLines = fields
        .filter((field) => {
          return field.type === 'text' && field.value;
        })
        .map((field) => {
          return `${field.name}: ${field.value}`;
        });
      return [...pages, formLines.join('\n')].join('\n\n').trim();
    } finally {
      await pdf.loadingTask.destroy();
    }
  } catch (error) {
    if (error instanceof Error && error.name === 'PasswordException') {
      throw new FileTextError('encrypted');
    }
    throw error;
  }
}
