import Link from 'next/link';

export default function IntegrationPage() {
  return (
    <main>
      <h1 className="text-4xl font-bold">Integration Page</h1>

      <p>
        This page will show all current integrations, similar to Home Assistant.
      </p>

      <p>It will also allow you to create a new integration.</p>

      <p>
        Basically we are going to be very similar to how Home Assistant works.
      </p>

      <br />
      <Link href="/integration/gmail">Gmail</Link>
    </main>
  );
}
