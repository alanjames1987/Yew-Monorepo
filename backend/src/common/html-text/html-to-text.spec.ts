import { confluenceToText, htmlToText } from './html-to-text';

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

describe('confluenceToText', () => {
  it('keeps the text of macros and code blocks, without their settings', () => {
    const storage =
      '<p>Run:</p><ac:structured-macro ac:name="code"><ac:parameter ac:name="language">bash</ac:parameter>' +
      '<ac:plain-text-body><![CDATA[if [ a < b ]; then echo "x & y"; fi]]></ac:plain-text-body></ac:structured-macro>' +
      '<ac:image><ri:attachment ri:filename="chart.png" /></ac:image>';

    expect(confluenceToText(storage)).toBe(
      'Run:\n\nif [ a < b ]; then echo "x & y"; fi',
    );
  });
});
