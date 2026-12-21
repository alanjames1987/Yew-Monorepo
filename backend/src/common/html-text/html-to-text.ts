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
