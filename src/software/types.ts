/** What we can say about one piece of software, using only the homepage, its headers and public DNS. */
export type SoftwareKind =
  | "cms" | "builder" | "shop" | "plugin" | "theme" | "framework" | "library"
  | "language" | "server" | "hosting" | "cdn" | "email" | "dns" | "analytics";

/**
 * certain: the site says so itself. likely: a pattern only this product normally leaves.
 * hint: consistent with this product, but other things could explain it.
 */
export type Confidence = "certain" | "likely" | "hint";

/**
 * current      the visible version is the newest in a line that still gets support
 * update       a newer release exists in the same line, or a newer supported line
 * unsupported  the maker has stopped supporting the visible version
 * hidden       it's a product you update yourself, but the site doesn't show the version (normal, not a fault)
 * managed      the provider looks after updates, so there is no version for the owner to manage
 * bundled      it comes with WordPress and is updated by updating WordPress
 * unknown      a version is visible but we have nothing trustworthy to compare it with
 */
export type SoftwareState = "current" | "update" | "unsupported" | "hidden" | "managed" | "bundled" | "unknown";

export interface PageInput {
  /** Final https homepage address. */
  url: string;
  headers: Headers;
  /** Homepage HTML, or null when it couldn't be read. May be cut off at the size limit. */
  html: string | null;
}
export interface DnsInput { mx: string[]; ns: string[]; txt: string[]; cname: string[] }

export interface RawDetection {
  /** Stable product id, for example "wordpress", "php", "jquery". */
  id: string;
  name: string;
  kind: SoftwareKind;
  confidence: Confidence;
  /** Exact places we saw it, each 120 characters or fewer. Plain text, never HTML. */
  evidence: string[];
  /** Only when the site itself shows one. */
  version: string | null;
  /** True when the provider does the updating (Squarespace, Shopify, Cloudflare...). */
  managed: boolean;
  /** The only sign is a file the page loads, which a site on another system could borrow. */
  fileOnly?: true;
}

export interface Detected extends RawDetection {
  state: SoftwareState;
  /** Newest release in the same line, and newest overall, when known. */
  latestInLine: string | null;
  latest: string | null;
  /** ISO date the visible line stops (or stopped) getting support. */
  supportEnds: string | null;
  /** One or two plain-English sentences: what this state means and its limits. */
  note: string;
  source: { name: string; url: string; fetchedAt: string } | null;
}

export interface SoftwareReport {
  items: Detected[];
  /** Other companies' addresses the homepage loads scripts or frames from. Hostnames only. */
  thirdParties: string[];
  /** False when the homepage couldn't be read, so an empty list means nothing. */
  pageRead: boolean;
  /** True when the page was longer than we read. */
  truncated: boolean;
}
