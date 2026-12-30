import { lookup as dnsLookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";

// The agent"s copy of the backend"s SSRF guard
// (backend/src/common/llm/check-model-address.ts, Trello B46wRySx): the
// agent and citation configs" baseUrl is checked by the backend on save,
// and here again before every use. Set ALLOW_PRIVATE_ADDRESSES the same on
// the agent as on the backend.
//
// ALLOW_PRIVATE_ADDRESSES (on by default) keeps a homelab"s Ollama on the LAN
// or on localhost working; the hosted service turns it off. Link-local
// addresses stay blocked either way: they hold the cloud metadata services
// (169.254.169.254, and Fargate"s task-credential endpoint 169.254.170.2) and
// no model server lives there.
//
// Known gap: the provider SDKs resolve the hostname again when they connect,
// so a DNS record that changes between the check and the connection can get
// past it. The hosted service also needs the network-level block for that.

export class PrivateModelAddressError extends Error {
  constructor() {
    super(
      "This address can't be used: it points to a private network address, and this server only allows public ones",
    );
    this.name = "modelAddress.private";
  }
}

export class InvalidModelAddressError extends Error {
  constructor() {
    super("The base URL must be a valid http or https address");
    this.name = "modelAddress.invalid";
  }
}

// Ollama"s own default when a config leaves baseUrl empty - checked like any
// other address so an empty baseUrl can't reach localhost in the cloud.
export const OLLAMA_DEFAULT_BASE_URL = "http://localhost:11434";

const alwaysBlocked = new BlockList();
alwaysBlocked.addSubnet("169.254.0.0", 16, "ipv4");
alwaysBlocked.addSubnet("fe80::", 10, "ipv6");

const privateRanges = new BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.168.0.0", 16],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const) {
  privateRanges.addSubnet(network, prefix, "ipv4");
}
for (const [network, prefix] of [
  ["::", 128],
  ["::1", 128],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
] as const) {
  privateRanges.addSubnet(network, prefix, "ipv6");
}

// BlockList matches IPv4-mapped IPv6 (::ffff:127.0.0.1) against the IPv4
// rules, so those can't be used to slip past.
function isBlocked(address: string, allowPrivate: boolean): boolean {
  const family = isIP(address) === 6 ? "ipv6" : "ipv4";
  const blocked = allowPrivate ? alwaysBlocked : privateRanges;
  return blocked.check(address, family);
}

export type AddressLookup = (
  hostname: string,
) => Promise<{ address: string }[]>;

// On unless set to false, matching the backend"s isPrivateAddressAllowed()
function isPrivateAddressAllowed(): boolean {
  return (
    String(process.env.ALLOW_PRIVATE_ADDRESSES ?? "").toLowerCase() !== "false"
  );
}

const defaultLookup: AddressLookup = (hostname) =>
  dnsLookup(hostname, { all: true, verbatim: true });

/**
 * Throws unless every address the URL"s host resolves to may be called.
 * Does nothing for an empty URL: providers then use their public default
 * endpoint (callers pass OLLAMA_DEFAULT_BASE_URL for Ollama).
 */
export async function checkModelAddress(
  baseUrl: string | null | undefined,
  lookup: AddressLookup = defaultLookup,
): Promise<void> {
  if (!baseUrl) {
    return;
  }

  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new InvalidModelAddressError();
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new InvalidModelAddressError();
  }

  // URL keeps the brackets around an IPv6 literal
  const hostname = url.hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(hostname)
    ? [hostname]
    : (await lookup(hostname)).map((entry) => entry.address);

  const allowPrivate = isPrivateAddressAllowed();
  if (addresses.some((address) => isBlocked(address, allowPrivate))) {
    throw new PrivateModelAddressError();
  }
}
