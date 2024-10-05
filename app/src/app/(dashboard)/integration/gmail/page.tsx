import Link from 'next/link';

export default function IntegrationGmailPage() {
  return (
    <main>
      <h1 className="text-4xl font-bold">Integration Gmail Page</h1>
      <p>This page will show all current Gmail integrations.</p>
      <p>It will also allow you to create a new Gmail integration.</p>
      <p>It will also allow you to read a Gmail integration.</p>
      <p>It will also allow you to delete a Gmail integration.</p>

      <br />
      <Link href="/integration/gmail/create_one">Create One</Link>
      <br />
      <br />
      <p>Mock Integration:</p>
      <br />
      <Link href="/integration/gmail/123456">Read One 123456</Link>
      <br />
      <Link href="/integration/gmail/234567">Read One 234567</Link>
      <br />
      <Link href="/integration/gmail/345678">Read One 345678</Link>
    </main>
  );
}
