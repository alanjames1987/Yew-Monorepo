import { convert, HtmlToTextOptions } from 'html-to-text';

const OPTIONS: HtmlToTextOptions = {
  wordwrap: false,
  selectors: [
    // Addresses would only add noise to search, so the words are enough
    { selector: 'a', options: { ignoreHref: true } },
    { selector: 'img', format: 'imageText' },
    ...['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].map((selector) => {
      return { selector, options: { uppercase: false } };
    }),
    {
      selector: 'table',
      format: 'dataTable',
      options: { uppercaseHeaderCells: false },
    },
  ],
  formatters: {
    /** The words that describe an image. */
    imageText: (element, _walk, builder) => {
      const { title, alt } = element.attribs ?? {};
      builder.addInline(title || alt || '');
    },
  },
};

/** The readable text of HTML, with paragraphs and lists on their own lines. */
export function htmlToText(html: string): string {
  return convert(html ?? '', OPTIONS).trim();
}

/**
 * The text of a Confluence page, in its storage format. Macros keep their
 * content, but not their settings, such as a code block's language.
 */
export function confluenceToText(storage: string): string {
  // Code blocks keep their text in CDATA, which HTML has no place for
  const html = (storage ?? '').replace(
    /<!\[CDATA\[([\s\S]*?)\]\]>/g,
    (_whole, text: string) => {
      return text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    },
  );
  return convert(html, {
    ...OPTIONS,
    selectors: [
      ...OPTIONS.selectors,
      { selector: 'ac\\:parameter', format: 'skip' },
      { selector: 'ri\\:attachment', format: 'skip' },
    ],
  }).trim();
}
