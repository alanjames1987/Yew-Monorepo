export default function IntegrationGmailReadOnePage({ params }: any) {
  return (
    <main>
      <h1 className="text-4xl font-bold">Integration Gmail Read One Page</h1>
      <p>This page will show a specific Gmail integration.</p>
      <p>
        It will show information like when the integration was created, when it
        last synced, etc. It will also should you all workspaces that are linked
        to this integration. It will also allow you to delete the integration.
      </p>
    </main>
  );
}
