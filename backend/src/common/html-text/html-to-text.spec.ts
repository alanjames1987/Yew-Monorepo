import { htmlToText } from './html-to-text';

describe('htmlToText', () => {
  it('keeps the words, on separate lines where they were', () => {
    const html =
      '<style>p{}</style><h2>Fixes &amp; more</h2><p>See <a href="https://x.example">the list</a>:</p>' +
      '<ul><li>One</li><li>Two</li></ul><img src="a.png" alt="A chart">' +
      '<table><tr><th>Name</th><th>Age</th></tr><tr><td>Ada</td><td>36</td></tr></table>';

    expect(htmlToText(html)).toBe(
      'Fixes & more\n\nSee the list:\n\n * One\n * Two\n\nA chart\n\nName   Age\nAda    36',
    );
  });

  it('returns nothing for nothing', () => {
    expect(htmlToText('')).toBe('');
    expect(htmlToText(undefined)).toBe('');
  });
});
