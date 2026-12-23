export const RULES_VERSION = "2026-12-23.1";

export const USER_AGENT =
  "TheColabCyberCheck/0.3 (+https://github.com/thecolab-clawd/cyber-check; free passive check requested by a visitor)";

export const DOH_URL = "https://cloudflare-dns.com/dns-query";

/** In preview, these are the only websites the checker may visit. */
export const PREVIEW_SITES: readonly string[] = ["thecolab.ai", "www.thecolab.ai"];

/** Domains whose owners have asked not to be checked. Covers every name under them. */
export const OPTED_OUT: readonly string[] = [];

/** True when the host, or any name above it, is on the list. */
export const optedOut = (host: string, list: readonly string[] = OPTED_OUT): boolean => list.some((d) => host === d || host.endsWith(`.${d}`));

export const LIMITS = {
  bodyBytes: 1024,
  dnsResponseBytes: 64 * 1024,
  /** How much of a homepage we read. It is discarded as soon as the rules have run. */
  pageBytes: 512 * 1024,
  dnsTimeoutMs: 4000,
  siteTimeoutMs: 8000,
  totalMs: 25000,
  /** DNS lookups plus website visits for one check. Workers' free plan allows 50. */
  requests: 48,
  /** Workers allows six open connections at once. */
  concurrency: 5,
  checksAtOnce: 20,
  redirects: 4,
  /** Pictures are extras. They only use requests the checks left over. */
  pictureBytes: 600 * 1024,
  pictureTimeoutMs: 5000,
  pictureRedirects: 2,
  /** Homepage pictures being taken at one time on one machine. Any more go without. */
  screensAtOnce: 6,
  /** The picture of the homepage. Starts after the page has been read. */
  screenMs: 14000,
  screenBytes: 700 * 1024,
  evidenceChars: 300,
} as const;

export type Mode = "production" | "preview";

/** Fails safe: a missing or misspelt setting is preview. */
export const modeFrom = (value: unknown): Mode => (value === "production" ? "production" : "preview");
