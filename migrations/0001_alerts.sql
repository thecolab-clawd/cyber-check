-- Opt-in alerts. Anything that could identify a person or an organisation is encrypted in "sealed"
-- or turned into a keyed fingerprint, so this database is no use without the ALERTS_SECRET.
CREATE TABLE alerts (
  id TEXT PRIMARY KEY,
  who TEXT NOT NULL UNIQUE,      -- fingerprint of domain + email
  mailbox TEXT NOT NULL,         -- fingerprint of the email
  status TEXT NOT NULL CHECK (status IN ('email', 'dns', 'active')),
  confirm_hash TEXT UNIQUE,      -- hash of the one-time link. Cleared the moment it's used
  sealed TEXT NOT NULL,
  expires_at INTEGER,            -- unconfirmed sign-ups only
  next_at INTEGER                -- when to look again
);
CREATE INDEX alerts_due ON alerts (status, next_at);
CREATE INDEX alerts_expiry ON alerts (expires_at);
CREATE INDEX alerts_mailbox ON alerts (mailbox);
-- How many sign-up emails went out today. Cleared after a day or two.
CREATE TABLE sends (day TEXT NOT NULL, key TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, key));
-- Fingerprints of mailboxes that asked never to hear from us.
CREATE TABLE stops (mailbox TEXT PRIMARY KEY);
