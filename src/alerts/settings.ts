import type { Mailer } from "./mail.ts";

const HOUR = 3600_000, DAY = 24 * HOUR;
export const ALERTS = {
  confirmMs: DAY, dnsMs: 7 * DAY,
  /** A little under an hour, so the next hourly run picks it up. */ dnsEvery: 50 * 60_000,
  every: 7 * DAY, /** A change is looked at again before we email anyone. */ again: 6 * HOUR, retry: DAY,
  renewAfter: 180 * DAY, renewGrace: 30 * DAY,
  /** The same check doesn't set off another email within this time. */ quiet: 30 * DAY,
  /** With alerts switched off this long, everything goes. */ paused: 60 * DAY,
  /** Sign-up emails a day: to one mailbox, to one email domain (not shared ones such as Gmail), from one internet address, and altogether. */
  perMailbox: 2, perMailDomain: 20, perCaller: 30, perDay: 300,
  /** Emails that fail in a row, a day apart, before we delete the sign-up. */ unsent: 8,
  /** Sites looked at in one hourly run, and when to stop starting new ones. */
  perRun: 20, dnsPerRun: 60, runMs: 10 * 60_000,
} as const;

/** Must match wrangler.jsonc. The other timer refreshes the notices. */
export const ALERTS_CRON = "41 * * * *";

/** Changes whenever the words people agree to change. Saved with each sign-up. */
export const CONSENT_VERSION = "2026-12-23";

export interface AlertsEnv {
  /** Exactly "on" switches the feature on, but only when everything below is there too. */
  ALERTS?: string;
  ALERTS_DB?: D1Database;
  EMAIL?: Mailer;
  /** A secret. At least 32 characters. Losing it makes every saved sign-up unreadable. */
  ALERTS_SECRET?: string;
  /** The address emails come from. */
  ALERTS_FROM?: string;
  /** Such as https://check.thecolab.dev. Links never use the address a request came in on. */
  ALERTS_ORIGIN?: string;
}
export interface Ready { db: D1Database; mailer: Mailer; secret: string; from: string; origin: string }

/** Null means off. A half-finished setup counts as off. */
export const alertsReady = (env: AlertsEnv): Ready | null => (env.ALERTS === "on" ? alertsSetUp(env) : null);

/** Set up, whether or not it's on. People must still be able to stop, and old records must still be deleted. */
export function alertsSetUp(env: AlertsEnv): Ready | null {
  const { ALERTS_DB: db, EMAIL: mailer, ALERTS_SECRET: secret, ALERTS_FROM: from, ALERTS_ORIGIN: origin } = env;
  if (!db || !mailer || !secret || secret.length < 32 || !from?.includes("@")) return null;
  if (!origin || !/^https:\/\/[a-z0-9.-]+$|^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) return null;
  return { db, mailer, secret, from, origin };
}
