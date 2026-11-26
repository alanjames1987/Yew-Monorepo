// Whether an integration can run on this install, as reported by the
// backend with each integration (its optional static checkAvailability() -
// see IntegrationAvailability in backend/src/integration/_base/main.ts).
export interface IntegrationAvailability {
  available: boolean;
  title?: string;
  message?: string;
  docsUrl?: string;
}
