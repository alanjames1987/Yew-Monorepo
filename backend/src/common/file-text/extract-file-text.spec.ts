import { readFileSync } from 'fs';
import { join } from 'path';

import { zipSync } from 'fflate';

import { MAX_FILE_TEXT_LENGTH, extractFileText } from './extract-file-text';
import { isReadableFilename, mimeTypeForFilename } from './file-types';

const FIXTURES = join(__dirname, '../../../test/fixtures/file-text');

const fixture = (filename: string) => {
  return { filename, bytes: readFileSync(join(FIXTURES, filename)) };
};

const textOf = async (input: Parameters<typeof extractFileText>[0]) => {
  const result = await extractFileText(input);
  if (!result.ok) {
    throw new Error(`Expected text, got ${JSON.stringify(result)}`);
  }
  return result.text;
};

describe('extractFileText', () => {
  it('reads every page of a PDF', async () => {
    expect(await textOf(fixture('sample.pdf'))).toBe(
      'Lease agreement for Contoso\n\nSigned on the second page',
    );
  });

  it('reads a PDF that restricts editing but opens without a password', async () => {
    expect(await textOf(fixture('restricted.pdf'))).toContain(
      'Lease agreement',
    );
  });

  it('reads Word paragraphs and tables', async () => {
    const text = await textOf(fixture('sample.docx'));

    expect(text).toContain('Quarterly Plan');
    expect(text).toContain('Renew the Contoso contract & review pricing.');
    expect(text).toContain('Zoë Müller');
  });

  it('reads every Excel sheet, with dates as dates', async () => {
    expect(await textOf(fixture('sample.xlsx'))).toBe(
      'Budget\nVendors\nItem\tCost\tDue\nLaptops\t1200.5\t2026-03-31\nContoso\tTRUE',
    );
  });

  it('reads PowerPoint slides in order, then speaker notes', async () => {
    const text = await textOf(fixture('sample.pptx'));

    expect(text.split(/\n+/)).toEqual([
      'Launch Review',
      'Ship the beta & collect feedback',
      'Risks',
      'Hiring is <behind> schedule',
      'Mention the backup plan',
    ]);
  });

  // Each hard-* file packs in the features most likely to lose text
  it.each([
    [
      'hard-word.docx',
      [
        'W_BULLET',
        'W_JAPANESE 契約書',
        'W_ARABIC عقد',
        'W_SPLIT_RUN',
        'W_CELL',
        'W_NESTED_TABLE',
        'W_TRACKED_INSERT',
        'W_CONTENT_CONTROL',
        'W_TEXTBOX',
      ],
    ],
    [
      // Has a chart on its own sheet
      'hard-excel.xlsx',
      [
        'X_SHEET',
        'X_TEXT',
        'X_FORMULA',
        '2026-03-31 14:30',
        '12345678901',
        'X_MERGED',
        'X_RICH',
        'X_FAR_CELL',
        'X_HIDDEN_TEXT',
      ],
    ],
    [
      'hard-powerpoint.pptx',
      [
        'P_TABLE',
        'P_GROUPED',
        'P_SPLIT_RUN',
        'P_JAPANESE 契約書',
        'P_SLIDE_12',
      ],
    ],
    [
      // The Japanese font isn't embedded, so it needs pdfjs-dist
      'hard-pdf.pdf',
      ['RIGHT2 column', 'D_ROTATED', 'D_JAPANESE 契約書', 'D_FORM_VALUE'],
    ],
  ])('keeps all the text of %s', async (filename, expectedTexts) => {
    const text = await textOf(fixture(filename));

    const missing = expectedTexts.filter((expected) => {
      return !text.includes(expected);
    });
    expect(missing).toEqual([]);
  });

  it('uses the MIME type when the name has no extension', async () => {
    const { bytes } = fixture('sample.pdf');

    expect(
      await textOf({ bytes, filename: 'Lease', mimeType: 'application/pdf' }),
    ).toContain('Lease agreement');
  });

  it.each([
    ['encrypted.pdf', 'encrypted'],
    ['encrypted.docx', 'encrypted'],
    ['scanned.pdf', 'no-text'],
  ])('reports %s as %s', async (filename, reason) => {
    expect(await extractFileText(fixture(filename))).toEqual({
      ok: false,
      reason,
    });
  });

  it.each(['pdf', 'docx', 'xlsx', 'pptx'])(
    'reports a damaged .%s as corrupt',
    async (extension) => {
      const { bytes } = fixture(`sample.${extension}`);
      const damaged = [bytes.subarray(0, 200), Buffer.from('not a document')];

      for (const part of damaged) {
        expect(
          await extractFileText({ bytes: part, filename: `x.${extension}` }),
        ).toEqual({ ok: false, reason: 'corrupt' });
      }
    },
  );

  it('refuses an Office file that expands to a huge size', async () => {
    const bytes = Buffer.from(
      zipSync({ 'ppt/slides/slide1.xml': new Uint8Array(501 * 1024 * 1024) }),
    );

    expect(await extractFileText({ bytes, filename: 'bomb.pptx' })).toEqual({
      ok: false,
      reason: 'too-large',
    });
  });

  it('refuses a file over maxBytes', async () => {
    expect(
      await extractFileText({
        bytes: Buffer.from('12345'),
        filename: 'a.txt',
        maxBytes: 4,
      }),
    ).toEqual({ ok: false, reason: 'too-large' });
  });

  it.each([
    ['UTF-8', Buffer.from('héllo')],
    ['UTF-8 with a byte order mark', Buffer.from('\ufeffhéllo')],
    ['UTF-16', Buffer.from('\ufeffhéllo', 'utf16le')],
  ])('reads %s text', async (_encoding, bytes) => {
    expect(await textOf({ bytes, filename: 'a.txt' })).toBe('héllo');
  });

  it('reports binary data with a text extension as unsupported', async () => {
    expect(
      await extractFileText({
        bytes: Buffer.from([0x47, 0x40, 0x00, 0x10]),
        filename: 'video.ts',
      }),
    ).toEqual({ ok: false, reason: 'unsupported' });
  });

  it('treats an empty text file as readable', async () => {
    expect(await textOf({ bytes: Buffer.alloc(0), filename: 'a.txt' })).toBe(
      '',
    );
  });

  it('says when it cut a long file short, without splitting an emoji', async () => {
    const bytes = Buffer.from(`${'a'.repeat(MAX_FILE_TEXT_LENGTH - 1)}😀`);

    const result = await extractFileText({ bytes, filename: 'a.txt' });

    expect(result).toEqual({
      ok: true,
      text: 'a'.repeat(MAX_FILE_TEXT_LENGTH - 1),
      truncated: true,
    });
  });
});

describe('file types', () => {
  it('accepts documents and text, and refuses the rest', () => {
    const accepted = ['a.PDF', 'a.docx', 'a.xlsx', 'a.pptx', 'a.md'];
    const refused = ['a.jpg', 'a.doc', 'a.zip', 'Makefile'];

    expect(accepted.every(isReadableFilename)).toBe(true);
    expect(refused.some(isReadableFilename)).toBe(false);
  });

  it('knows document and text MIME types', () => {
    expect(mimeTypeForFilename('a.pdf')).toBe('application/pdf');
    expect(mimeTypeForFilename('a.md')).toBe('text/markdown');
  });
});
