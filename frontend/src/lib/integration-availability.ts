// Whether an integration can run on this install, as reported by the
// backend with each integration (its optional static checkAvailability() -
// see IntegrationAvailability in backend/src/integration/_base/main.ts).
export interface IntegrationAvailability {
  available: boolean;
  title?: string;
  message?: string;
  docsUrl?: string;
}

// An optional note from an integration's manifest ("notice"), shown when
// someone adds or views it - e.g. Hello World is for testing only. Purely
// informational: it says nothing about whether the integration can run.
export interface IntegrationNotice {
  title: string;
  message?: string;
}
