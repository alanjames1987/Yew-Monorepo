import Link from 'next/link';

export default function WorkspacePage() {
  return (
    <main>
      <h1 className="text-4xl font-bold">Workspace Page</h1>
      <p>This page will show all current workspaces.</p>
      <p>It will also allow you to create a new workspace.</p>
      <p>It will also allow you to update a workspace.</p>
      <p>It will also allow you to delete a workspace.</p>

      <br />
      <Link href="/workspace/create_one">Create One</Link>
      <br />
      <br />
      <p>Mock Workspace:</p>
      <br />
      <Link href="/workspace/123456">Read One 123456</Link>
    </main>
  );
}
