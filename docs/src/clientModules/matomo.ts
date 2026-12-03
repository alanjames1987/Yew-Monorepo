import type { ClientModule } from "@docusaurus/types";

// The Matomo snippet in docusaurus.config.ts tracks the first page view.
// Docusaurus changes pages client-side after that, so each later page view
// is sent from here. Hash-only changes (jumping to a heading) are not a new
// page view.
declare global {
  interface Window {
    _paq?: unknown[][];
  }
}

const clientModule: ClientModule = {
  onRouteDidUpdate({ location, previousLocation }) {
    if (!previousLocation) return;
    if (
      location.pathname === previousLocation.pathname &&
      location.search === previousLocation.search
    ) {
      return;
    }
    // The document title updates a tick later, so defer to send the new one.
    setTimeout(() => {
      const paq = (window._paq = window._paq || []);
      paq.push([
        "setReferrerUrl",
        window.location.origin +
          previousLocation.pathname +
          previousLocation.search,
      ]);
      paq.push(["setCustomUrl", window.location.href]);
      paq.push(["setDocumentTitle", document.title]);
      paq.push(["trackPageView"]);
      paq.push(["enableLinkTracking"]);
    });
  },
};

export default clientModule;
