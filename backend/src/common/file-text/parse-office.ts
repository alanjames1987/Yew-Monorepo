import { parseOffice as parseOfficeFile } from 'officeparser';

import { assertReadableOfficeZip } from './office-zip';

/** The text of a Word, Excel or PowerPoint file. */
export async function parseOffice(bytes: Buffer): Promise<string> {
  assertReadableOfficeZip(bytes);

  const document = await parseOfficeFile(bytes, { allowRemoteAssets: false });
  const { value: text } = await document.to('text');

  // Excel only: the text output leaves out the names of the sheets
  const sheetNames = document.content.flatMap((node) => {
    return node.type === 'sheet' ? [node.metadata.sheetName] : [];
  });
  if (!text.trim()) {
    return '';
  }
  return [...sheetNames, text].join('\n').trim();
}
