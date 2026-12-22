/** One release line, for example PHP 8.3. */
export interface Cycle {
  cycle: string;
  latest: string | null;
  latestDate: string | null;
  /** ISO date support ends, true = already ended (date unknown), false/null = no end date known. */
  eol: string | boolean | null;
}
export interface ProductData { source: { name: string; url: string }; fetchedAt: string; cycles: Cycle[] }

/** A link to someone else's advisory. We keep the title and date, never the text. */
export interface Article {
  title: string;
  /** https only, on that source's own allow-listed host. */
  url: string;
  source: string;
  /** ISO date, YYYY-MM-DD. */
  published: string;
  /** Product id as used in src/software, or null for a general alert. */
  product: string | null;
  /** Versions the source says contain the fix. */
  fixedIn: string[];
}
export interface SourceState {
  id: string; name: string; url: string;
  /** Last time this source was read successfully. */
  fetchedAt: string | null;
  /** False when the most recent attempt failed and we're showing older data. */
  ok: boolean;
}
export interface Feeds {
  version: 1;
  /** Last time a refresh was attempted. */
  attemptedAt: string;
  products: Record<string, ProductData>;
  articles: Article[];
  sources: SourceState[];
}
/** What goes to the browser for one report. */
export interface News {
  /** For products found on this site, newest first. */
  related: (Article & { productName: string; newerThanYours: boolean })[];
  /** New Zealand and general alerts, newest first. */
  general: Article[];
  sources: SourceState[];
}
